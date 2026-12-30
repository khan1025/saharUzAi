package uz.sahar.admin;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpHeaders;

import static org.junit.jupiter.api.Assertions.*;

class ApiErrorsTest {

    private final ApiErrors errors = new ApiErrors();

    @Test
    void rateLimitReturns429() {
        var response = errors.rateLimited(
                new LoginRateLimitException(900));

        assertEquals(
                HttpStatus.TOO_MANY_REQUESTS,
                response.getStatusCode());
    }

    @Test
    void retryAfterHeaderIsPresent() {
        var response = errors.rateLimited(
                new LoginRateLimitException(900));

        assertEquals(
                "900",
                response.getHeaders()
                        .getFirst(HttpHeaders.RETRY_AFTER));
    }

    @Test
    void rateLimitResponseBodyIsCorrect() {
        var response = errors.rateLimited(
                new LoginRateLimitException(120));

        assertNotNull(response.getBody());

        assertEquals(
                "TOO_MANY_REQUESTS",
                response.getBody().get("error"));

        assertEquals(
                120L,
                response.getBody().get("retryAfter"));
    }

    @Test
    void existingConflictHandlerStillWorks() {
        var response = errors.conflict();

        assertEquals(
                HttpStatus.CONFLICT,
                response.getStatusCode());
    }
}
