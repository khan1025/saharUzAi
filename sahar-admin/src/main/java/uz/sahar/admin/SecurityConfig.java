package uz.sahar.admin;

import java.nio.charset.StandardCharsets;
import javax.crypto.spec.SecretKeySpec;

import com.nimbusds.jose.jwk.source.ImmutableSecret;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfig {

    @Bean
    SecretKeySpec key(
            @Value("${sahar.jwt-secret}") String secret) {

        if (secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalArgumentException(
                    "JWT_SECRET must be at least 32 bytes");
        }

        return new SecretKeySpec(
                secret.getBytes(StandardCharsets.UTF_8),
                "HmacSHA256");
    }

    @Bean
    JwtDecoder decoder(SecretKeySpec key, JdbcTemplate db) {

        NimbusJwtDecoder decoder =
                NimbusJwtDecoder.withSecretKey(key)
                        .macAlgorithm(MacAlgorithm.HS256)
                        .build();

        OAuth2TokenValidator<Jwt> versionValidator = jwt -> {

            Object version = jwt.getClaims().get("token_version");

            if (!(version instanceof Number)
                    || jwt.getSubject() == null
                    || jwt.getExpiresAt() == null) {
                return invalidToken();
            }

            var rows = db.queryForList(
                    """
                    SELECT enabled, token_version
                    FROM app_user
                    WHERE username = ?
                    """,
                    jwt.getSubject());

            if (rows.isEmpty()) {
                return invalidToken();
            }

            var user = rows.get(0);

            if (!Boolean.TRUE.equals(user.get("enabled"))) {
                return invalidToken();
            }

            long databaseVersion =
                    ((Number) user.get("token_version"))
                            .longValue();

            long tokenVersion =
                    ((Number) version).longValue();

            if (databaseVersion != tokenVersion) {
                return invalidToken();
            }

            return OAuth2TokenValidatorResult.success();
        };

        decoder.setJwtValidator(
                new DelegatingOAuth2TokenValidator<>(
                        JwtValidators.createDefault(),
                        versionValidator));

        return decoder;
    }

    private OAuth2TokenValidatorResult invalidToken() {
        return OAuth2TokenValidatorResult.failure(
                new OAuth2Error(
                        "invalid_token",
                        "Session is no longer valid",
                        null));
    }

    @Bean
    JwtEncoder encoder(SecretKeySpec key) {
        return new NimbusJwtEncoder(
                new ImmutableSecret<>(key));
    }

    @Bean
    BCryptPasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    UserDetailsService users(
            @Value("${sahar.admin-password}") String password,
            BCryptPasswordEncoder encoder,
            JdbcTemplate db) {

        if (password.length() < 12
                || password.getBytes(
                        StandardCharsets.UTF_8).length > 72) {
            throw new IllegalArgumentException(
                    "ADMIN_PASSWORD must be 12-72 bytes");
        }

        db.update(
                """
                INSERT INTO app_user
                (username, password_hash, role)
                VALUES ('admin', ?, 'ADMIN')
                ON CONFLICT DO NOTHING
                """,
                encoder.encode(password));

        return name -> {
            var rows = db.queryForList(
                    "SELECT * FROM app_user WHERE username=?",
                    name);

            if (rows.isEmpty()) {
                throw new UsernameNotFoundException(name);
            }

            var row = rows.get(0);

            return User.withUsername(name)
                    .password((String) row.get("password_hash"))
                    .roles((String) row.get("role"))
                    .disabled(!Boolean.TRUE.equals(
                            row.get("enabled")))
                    .build();
        };
    }

    @Bean
    JwtAuthenticationConverter jwtConverter(
            JdbcTemplate db) {

        var converter = new JwtAuthenticationConverter();

        converter.setJwtGrantedAuthoritiesConverter(jwt -> {
            Object version =
                    jwt.getClaims().get("token_version");

            if (!(version instanceof Number)) {
                return java.util.List.of();
            }

            var rows = db.queryForList(
                    """
                    SELECT role FROM app_user
                    WHERE username = ?
                    AND enabled = true
                    AND token_version = ?
                    """,
                    jwt.getSubject(),
                    ((Number) version).longValue());

            if (rows.isEmpty()) {
                return java.util.List.of();
            }

            return java.util.List.of(
                    new org.springframework.security.core.authority
                            .SimpleGrantedAuthority(
                            "ROLE_" + rows.get(0).get("role")));
        });

        return converter;
    }

    @Bean
    SecurityFilterChain filter(
            HttpSecurity http,
            JwtAuthenticationConverter converter)
            throws Exception {

        return http
                .csrf(c -> c.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(
                        SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ERROR)
                        .permitAll()
                        .requestMatchers(
                                "/actuator/health",
                                "/api/auth/login",
                                "/",
                                "/index.html",
                                "/swagger-ui/**",
                                "/swagger-ui.html",
                                "/v3/api-docs/**")
                        .permitAll()
                        .requestMatchers(
                                HttpMethod.GET,
                                "/api/v1/branches",
                                "/api/v1/products",
                                "/api/v1/stock")
                        .hasAnyRole("ADMIN", "VIEWER")
                        .requestMatchers(HttpMethod.GET, "/api/v1/users/cashier/me").hasRole("CASHIER")
                        .requestMatchers(HttpMethod.POST, "/api/v1/pos/campaigns/reserve").hasRole("CASHIER")
                        .requestMatchers(HttpMethod.POST, "/api/v1/pos/sales", "/api/v1/pos/shifts").hasRole("CASHIER")
                        .requestMatchers(HttpMethod.POST, "/api/v1/pos/control/enter", "/api/v1/pos/control/renew", "/api/v1/pos/control/leave").hasRole("CASHIER")
                        .requestMatchers(HttpMethod.POST, "/api/v1/pos/control/approve").hasAnyRole("ADMIN","MANAGER")
                        .anyRequest()
                        .hasRole("ADMIN"))
                .oauth2ResourceServer(o -> o.jwt(
                        j -> j.jwtAuthenticationConverter(
                                converter)))
                .build();
    }
}
