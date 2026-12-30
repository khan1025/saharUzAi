package uz.sahar.admin;

import java.time.Clock;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Supplier;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class LoginAttemptService {

    private final int maxAttempts;
    private final int maxIpRequests;
    private final long window;
    private final long blockTime;
    private final long ipWindow;
    private final int maxEntries;

    private final Clock clock;

    private final Map<Key, Attempt> attempts = new HashMap<>();
    private final Map<String, Attempt> ipRequests = new HashMap<>();

    private final ReentrantLock[] locks = new ReentrantLock[1024];

    @Autowired
    public LoginAttemptService(
            @Value("${sahar.rate-limit.max-attempts:5}")
            int maxAttempts,

            @Value("${sahar.rate-limit.max-ip-requests:30}")
            int maxIpRequests,

            @Value("${sahar.rate-limit.window-seconds:300}")
            long windowSeconds,

            @Value("${sahar.rate-limit.block-seconds:900}")
            long blockSeconds,

            @Value("${sahar.rate-limit.ip-window-seconds:60}")
            long ipWindowSeconds,

            @Value("${sahar.rate-limit.max-entries:20000}")
            int maxEntries) {

        this(Clock.systemUTC(), maxAttempts, maxIpRequests,
                windowSeconds, blockSeconds,
                ipWindowSeconds, maxEntries);
    }

    LoginAttemptService(Clock clock) {
        this(clock, 5, 30, 300, 900, 60, 20000);
    }

    LoginAttemptService(
            Clock clock,
            int maxAttempts,
            int maxIpRequests,
            long windowSeconds,
            long blockSeconds,
            long ipWindowSeconds,
            int maxEntries) {

        if (maxAttempts < 1 || maxIpRequests < 1
                || windowSeconds < 1 || blockSeconds < 1
                || ipWindowSeconds < 1 || maxEntries < 1) {
            throw new IllegalArgumentException(
                    "Invalid rate limit configuration");
        }

        this.clock = clock;
        this.maxAttempts = maxAttempts;
        this.maxIpRequests = maxIpRequests;
        this.window = Math.multiplyExact(windowSeconds, 1000L);
        this.blockTime = Math.multiplyExact(blockSeconds, 1000L);
        this.ipWindow = Math.multiplyExact(ipWindowSeconds, 1000L);
        this.maxEntries = maxEntries;

        for (int i = 0; i < locks.length; i++) {
            locks[i] = new ReentrantLock();
        }
    }

    private record Key(String username, String ip) {}

    private static class Attempt {

        int count;
        long started;
        long blockedUntil;
        boolean active;

        Attempt(long now) {
            started = now;
        }
    }

    private long seconds(long milliseconds) {
        return Math.max(1, (milliseconds + 999) / 1000);
    }

    public synchronized long checkIp(String ip) {

        long now = clock.millis();

        ipRequests.entrySet().removeIf(e ->
                now - e.getValue().started >= ipWindow);

        if (!ipRequests.containsKey(ip)
                && ipRequests.size() >= maxEntries) {
            return seconds(ipWindow);
        }

        Attempt state = ipRequests.computeIfAbsent(
                ip, k -> new Attempt(now));

        if (state.count >= maxIpRequests) {
            return seconds(
                    state.started + ipWindow - now);
        }

        state.count++;
        return 0;
    }

    private synchronized void reserve(Key key) {

        long now = clock.millis();

        attempts.entrySet().removeIf(e -> {

            Attempt a = e.getValue();

            if (a.active) {
                return false;
            }

            return a.blockedUntil > 0
                    ? now >= a.blockedUntil
                    : now - a.started >= window;
        });

        if (!attempts.containsKey(key)
                && attempts.size() >= maxEntries) {
            throw new LoginRateLimitException(60);
        }

        Attempt state = attempts.computeIfAbsent(
                key, k -> new Attempt(now));

        if (state.blockedUntil > now) {
            throw new LoginRateLimitException(
                    seconds(state.blockedUntil - now));
        }

        state.active = true;
    }

    private synchronized void failure(Key key) {

        long now = clock.millis();
        Attempt state = attempts.get(key);

        if (now - state.started >= window) {
            state.started = now;
            state.count = 0;
        }

        state.count++;

        if (state.count >= maxAttempts) {
            state.blockedUntil = now + blockTime;
        }
    }

    private synchronized void release(Key key) {

        Attempt state = attempts.get(key);

        if (state != null) {
            state.active = false;

            if (state.count == 0) {
                attempts.remove(key);
            }
        }
    }

    public <T> T authenticate(
            String username,
            String ip,
            Supplier<T> authentication) {

        Key key = new Key(username, ip);

        ReentrantLock lock = locks[
                Math.floorMod(key.hashCode(), locks.length)];

        lock.lock();

        try {
            reserve(key);

            try {
                T result = authentication.get();

                synchronized (this) {
                    attempts.remove(key);
                }

                return result;

            } catch (ResponseStatusException ex) {

                if (ex.getStatusCode().value() == 401) {
                    failure(key);
                }

                throw ex;

            } finally {
                release(key);
            }

        } finally {
            lock.unlock();
        }
    }
}
