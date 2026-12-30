package uz.sahar.admin;

import java.io.IOException;
import java.util.Map;

import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class LoginRateLimitFilter
        extends OncePerRequestFilter {

    private final LoginAttemptService attempts;
    private final ObjectMapper mapper;

    public LoginRateLimitFilter(
            LoginAttemptService attempts,
            ObjectMapper mapper) {

        this.attempts = attempts;
        this.mapper = mapper;
    }

    @Override
    protected boolean shouldNotFilter(
            HttpServletRequest request) {

        return !"POST".equalsIgnoreCase(request.getMethod())
                || !(request.getContextPath()
                + "/api/auth/login")
                .equals(request.getRequestURI());
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain chain)
            throws ServletException, IOException {

        long retry = attempts.checkIp(
                request.getRemoteAddr());

        if (retry > 0) {
            response.setStatus(429);
            response.setHeader(
                    "Retry-After", String.valueOf(retry));
            response.setHeader(
                    "Cache-Control", "no-store");
            response.setHeader(
                    "X-Content-Type-Options", "nosniff");
            response.setHeader(
                    "X-Frame-Options", "DENY");
            response.setContentType("application/json");
            response.setCharacterEncoding("UTF-8");

            mapper.writeValue(
                    response.getOutputStream(),
                    Map.of(
                            "error", "TOO_MANY_REQUESTS",
                            "message", "Too many login attempts. Try again later.",
                            "retryAfter", retry));

            return;
        }

        chain.doFilter(request, response);
    }
}
