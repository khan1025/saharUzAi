package uz.sahar.admin;

public class LoginRateLimitException extends RuntimeException {

    private final long retryAfter;

    public LoginRateLimitException(long retryAfter) {
        super("Too many login attempts");
        this.retryAfter = retryAfter;
    }

    public long getRetryAfter() {
        return retryAfter;
    }
}
