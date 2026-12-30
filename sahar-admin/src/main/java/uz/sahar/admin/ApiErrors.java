package uz.sahar.admin;

import java.util.Map;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;

@RestControllerAdvice
public class ApiErrors {

    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<Map<String, String>> conflict() {

        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of(
                        "error", "Data constraint violation"));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<Map<String, String>> invalidJson() {

        return ResponseEntity.badRequest()
                .body(Map.of(
                        "error", "INVALID_JSON",
                        "message", "Invalid JSON request body"));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Map<String, String>> validationError() {

        return ResponseEntity.badRequest()
                .body(Map.of(
                        "error", "VALIDATION_ERROR",
                        "message", "Request validation failed"));
    }

    @ExceptionHandler(LoginRateLimitException.class)
    ResponseEntity<Map<String, Object>> rateLimited(
            LoginRateLimitException exception) {

        return ResponseEntity
                .status(HttpStatus.TOO_MANY_REQUESTS)
                .header(
                        HttpHeaders.RETRY_AFTER,
                        String.valueOf(exception.getRetryAfter()))
                .body(Map.of(
                        "error", "TOO_MANY_REQUESTS",
                        "message", "Too many login attempts. Try again later.",
                        "retryAfter", exception.getRetryAfter()));
    }
}
