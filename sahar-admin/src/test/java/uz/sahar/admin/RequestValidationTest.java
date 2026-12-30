package uz.sahar.admin;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.*;

class RequestValidationTest {

    private final ApiErrors errors = new ApiErrors();

    @Test
    void malformedJsonReturns400() {
        var response = errors.invalidJson();

        assertEquals(
                HttpStatus.BAD_REQUEST,
                response.getStatusCode());

        assertNotNull(response.getBody());

        assertEquals(
                "INVALID_JSON",
                response.getBody().get("error"));
    }

    @Test
    void validationFailureReturns400() {
        var response = errors.validationError();

        assertEquals(
                HttpStatus.BAD_REQUEST,
                response.getStatusCode());

        assertNotNull(response.getBody());

        assertEquals(
                "VALIDATION_ERROR",
                response.getBody().get("error"));
    }
}
