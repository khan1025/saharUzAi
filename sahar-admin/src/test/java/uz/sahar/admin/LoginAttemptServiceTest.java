package uz.sahar.admin;

import java.time.Clock;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class LoginAttemptServiceTest {

    private LoginAttemptService service;
    private AtomicLong time;
    private Clock clock;

    private static final String USER = "test_viewer";
    private static final String IP = "127.0.0.1";

    @BeforeEach
    void setUp() {

        time = new AtomicLong(1_800_000_000_000L);
        clock = mock(Clock.class);

        when(clock.millis())
                .thenAnswer(invocation -> time.get());

        service = new LoginAttemptService(clock);
    }

    private void advance(long seconds) {
        time.addAndGet(seconds * 1000);
    }

    private void fail() {

        assertThrows(ResponseStatusException.class, () ->
                service.authenticate(USER, IP, () -> {
                    throw new ResponseStatusException(
                            HttpStatus.UNAUTHORIZED);
                }));
    }

    private String success() {
        return service.authenticate(USER, IP, () -> "OK");
    }

    private void blockUser() {
        for (int i = 0; i < 5; i++) {
            fail();
        }
    }

    @Test
    void firstLoginAllowed() {
        assertEquals("OK", success());
    }

    @Test
    void fiveFailuresAllowed() {
        blockUser();
    }

    @Test
    void sixthAttemptBlocked() {
        blockUser();
        var ex = assertThrows(
                LoginRateLimitException.class, this::success);
        assertEquals(900, ex.getRetryAfter());
    }

    @Test
    void retryAfterDecreases() {
        blockUser();
        advance(60);
        var ex = assertThrows(
                LoginRateLimitException.class, this::success);
        assertEquals(840, ex.getRetryAfter());
    }

    @Test
    void blockExpiresAfterFifteenMinutes() {
        blockUser();
        advance(900);
        assertEquals("OK", success());
    }

    @Test
    void attemptWindowExpires() {
        for (int i = 0; i < 4; i++) fail();
        advance(300);
        blockUser();
        assertThrows(
                LoginRateLimitException.class, this::success);
    }

    @Test
    void successfulLoginResetsFailures() {
        for (int i = 0; i < 4; i++) fail();
        assertEquals("OK", success());
        for (int i = 0; i < 4; i++) fail();
        assertEquals("OK", success());
    }

    @Test
    void successfulLoginsNeverCreateFailureBlock() {
        for (int i = 0; i < 100; i++) {
            assertEquals("OK", success());
        }
    }

    @Test
    void internalErrorsDoNotCountAsFailures() {
        for (int i = 0; i < 20; i++) {
            assertThrows(IllegalStateException.class, () ->
                    service.authenticate(USER, IP, () -> {
                        throw new IllegalStateException(
                                "Database unavailable");
                    }));
        }
        assertEquals("OK", success());
    }

    @Test
    void badRequestDoesNotCountAsFailure() {
        for (int i = 0; i < 10; i++) {
            assertThrows(ResponseStatusException.class, () ->
                    service.authenticate(USER, IP, () -> {
                        throw new ResponseStatusException(
                                HttpStatus.BAD_REQUEST);
                    }));
        }
        assertEquals("OK", success());
    }

    @Test
    void differentUserHasIndependentLimit() {
        blockUser();
        assertEquals("OK", service.authenticate(
                "another_user", IP, () -> "OK"));
    }

    @Test
    void differentIpHasIndependentLimit() {
        blockUser();
        assertEquals("OK", service.authenticate(
                USER, "192.0.2.10", () -> "OK"));
    }

    @Test
    void thirtyIpRequestsAllowed() {
        for (int i = 0; i < 30; i++) {
            assertEquals(0, service.checkIp(IP));
        }
    }

    @Test
    void thirtyFirstIpRequestBlocked() {
        for (int i = 0; i < 30; i++) service.checkIp(IP);
        assertEquals(60, service.checkIp(IP));
    }

    @Test
    void ipLimitExpiresAfterOneMinute() {
        for (int i = 0; i < 30; i++) service.checkIp(IP);
        advance(60);
        assertEquals(0, service.checkIp(IP));
    }

    @Test
    void parallelFailuresRespectLimit() {

        AtomicInteger executed = new AtomicInteger();

        IntStream.range(0, 100).parallel().forEach(i -> {
            try {
                service.authenticate(USER, IP, () -> {
                    executed.incrementAndGet();
                    throw new ResponseStatusException(
                            HttpStatus.UNAUTHORIZED);
                });
            } catch (ResponseStatusException
                     | LoginRateLimitException ignored) {
            }
        });

        assertEquals(5, executed.get());
    }

    @Test
    void parallelSuccessfulLoginsRemainAllowed() {

        long allowed = IntStream.range(0, 100)
                .parallel()
                .filter(i -> "OK".equals(success()))
                .count();

        assertEquals(100, allowed);
    }

    @Test
    void sameKeyAuthenticationIsSerialized() {

        AtomicInteger active = new AtomicInteger();
        AtomicInteger peak = new AtomicInteger();

        IntStream.range(0, 100).parallel().forEach(i ->
                service.authenticate(USER, IP, () -> {
                    int current = active.incrementAndGet();
                    try {
                        peak.accumulateAndGet(current, Math::max);
                        Thread.yield();
                        return "OK";
                    } finally {
                        active.decrementAndGet();
                    }
                }));

        assertEquals(1, peak.get());
    }

    @Test
    void parallelIpRequestsRespectLimit() {

        long allowed = IntStream.range(0, 100)
                .parallel()
                .filter(i -> service.checkIp(IP) == 0)
                .count();

        assertEquals(30, allowed);
    }

    @Test
    void differentIpHasIndependentRequestLimit() {
        for (int i = 0; i < 30; i++) service.checkIp(IP);
        assertEquals(0, service.checkIp("192.0.2.20"));
    }

    @Test
    void customConfigurationWorks() {

        service = new LoginAttemptService(
                clock, 2, 3, 60, 120, 10, 100);

        fail();
        fail();

        var ex = assertThrows(
                LoginRateLimitException.class, this::success);

        assertEquals(120, ex.getRetryAfter());

        for (int i = 0; i < 3; i++) {
            assertEquals(0, service.checkIp(IP));
        }

        assertEquals(10, service.checkIp(IP));
    }

    @Test
    void invalidConfigurationRejected() {
        assertThrows(IllegalArgumentException.class, () ->
                new LoginAttemptService(
                        clock, 0, 30, 300, 900, 60, 100));
    }
}
