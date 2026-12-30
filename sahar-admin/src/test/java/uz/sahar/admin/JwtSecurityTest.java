package uz.sahar.admin;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class JwtSecurityTest {

    private JdbcTemplate db;
    private JwtEncoder encoder;
    private JwtDecoder decoder;

    private static final String SQL = """
            SELECT enabled, token_version
            FROM app_user
            WHERE username = ?
            """;

    @BeforeEach
    void setUp() {
        db = mock(JdbcTemplate.class);

        SecurityConfig config = new SecurityConfig();

        SecretKeySpec key = config.key(
                "sahar-unit-test-secret-key-1234567890");

        encoder = config.encoder(key);
        decoder = config.decoder(key, db);
    }

    private String token(Long version, Instant expiresAt) {
        var builder = JwtClaimsSet.builder()
                .subject("test_viewer")
                .issuedAt(Instant.now().minusSeconds(600))
                .expiresAt(expiresAt);

        if (version != null) {
            builder.claim("token_version", version);
        }

        return encoder.encode(
                JwtEncoderParameters.from(
                        JwsHeader.with(MacAlgorithm.HS256).build(),
                        builder.build()))
                .getTokenValue();
    }

    private void mockUser(boolean enabled, long version) {
        when(db.queryForList(SQL, "test_viewer"))
                .thenReturn(List.of(Map.of(
                        "enabled", enabled,
                        "token_version", version)));
    }

    @Test
    void validTokenAccepted() {
        mockUser(true, 3);

        assertDoesNotThrow(() ->
                decoder.decode(token(
                        3L, Instant.now().plusSeconds(900))));
    }

    @Test
    void outdatedTokenRejected() {
        mockUser(true, 3);

        assertThrows(JwtException.class, () ->
                decoder.decode(token(
                        2L, Instant.now().plusSeconds(900))));
    }

    @Test
    void disabledUserRejected() {
        mockUser(false, 3);

        assertThrows(JwtException.class, () ->
                decoder.decode(token(
                        3L, Instant.now().plusSeconds(900))));
    }

    @Test
    void missingTokenVersionRejected() {
        mockUser(true, 3);

        assertThrows(JwtException.class, () ->
                decoder.decode(token(
                        null, Instant.now().plusSeconds(900))));
    }

    @Test
    void expiredTokenRejected() {
        mockUser(true, 3);

        assertThrows(JwtException.class, () ->
                decoder.decode(token(
                        3L, Instant.now().minusSeconds(300))));
    }

    @Test
    void deletedUserRejected() {
        when(db.queryForList(SQL, "test_viewer"))
                .thenReturn(List.of());

        assertThrows(JwtException.class, () ->
                decoder.decode(token(
                        3L, Instant.now().plusSeconds(900))));
    }

    @Test
    void reactivatedAccountRejectsOldToken() {
        mockUser(true, 5);

        assertThrows(JwtException.class, () ->
                decoder.decode(token(
                        3L, Instant.now().plusSeconds(900))));
    }
}
