package uz.sahar.admin;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.nio.charset.StandardCharsets;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final JdbcTemplate db;
    private final BCryptPasswordEncoder passwords;
    private final JwtEncoder encoder;
    private final LoginAttemptService attempts;
    private final String dummyHash;

    public AuthController(
            JdbcTemplate db,
            BCryptPasswordEncoder passwords,
            JwtEncoder encoder,
            LoginAttemptService attempts) {

        this.db = db;
        this.passwords = passwords;
        this.encoder = encoder;
        this.attempts = attempts;

        this.dummyHash = passwords.encode(
                UUID.randomUUID().toString());
    }

    record Login(
            @NotBlank @Size(max = 100) String username,
            @NotBlank @Size(max = 72) String password
    ) {}

    @PostMapping("/login")
    Map<String, Object> login(
            @Valid @RequestBody Login body,
            HttpServletRequest request) {

        if (body.password().getBytes(
                StandardCharsets.UTF_8).length > 72) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid password length");
        }

        return attempts.authenticate(
                body.username(),
                request.getRemoteAddr(),
                () -> authenticate(body));
    }

    private Map<String, Object> authenticate(Login body) {

        var rows = db.queryForList(
                """
                SELECT username, password_hash,
                       enabled, token_version, role
                FROM app_user
                WHERE username = ?
                """,
                body.username());

        Map<String, Object> user =
                rows.isEmpty() ? null : rows.get(0);

        String hash = user == null
                ? dummyHash
                : (String) user.get("password_hash");

        boolean validPassword = passwords.matches(
                body.password(), hash);

        if (user == null
                || !validPassword
                || !Boolean.TRUE.equals(user.get("enabled"))) {

            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Invalid credentials");
        }

        Instant now = Instant.now();

        var claims = JwtClaimsSet.builder()
                .subject((String) user.get("username"))
                .id(java.util.UUID.randomUUID().toString())
                .issuedAt(now)
                .expiresAt(now.plusSeconds(900))
                .claim("token_version",
                        ((Number) user.get("token_version"))
                                .longValue())
                .build();

        String token = encoder.encode(
                JwtEncoderParameters.from(
                        JwsHeader.with(
                                MacAlgorithm.HS256).build(),
                        claims))
                .getTokenValue();

        return Map.of(
                "access_token", token,
                "expires_in", 900,
                "role", user.get("role"),
                "token_type", "Bearer");
    }
}
