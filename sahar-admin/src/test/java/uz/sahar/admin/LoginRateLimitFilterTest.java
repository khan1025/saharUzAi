package uz.sahar.admin;

import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.FilterChain;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class LoginRateLimitFilterTest {

    private LoginAttemptService service;
    private LoginRateLimitFilter filter;

    @BeforeEach
    void setUp() {
        service = mock(LoginAttemptService.class);
        filter = new LoginRateLimitFilter(
                service, new ObjectMapper());
    }

    @Test
    void allowedLoginContinues() throws Exception {
        var request = new MockHttpServletRequest(
                "POST", "/api/auth/login");
        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);

        filter.doFilter(request, response, chain);

        verify(service).checkIp(request.getRemoteAddr());
        verify(chain).doFilter(request, response);
    }

    @Test
    void blockedLoginReturns429() throws Exception {
        var request = new MockHttpServletRequest(
                "POST", "/api/auth/login");
        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);

        when(service.checkIp(anyString()))
                .thenReturn(60L);

        filter.doFilter(request, response, chain);

        assertEquals(429, response.getStatus());
        assertEquals("60",
                response.getHeader("Retry-After"));
        assertTrue(response.getContentAsString()
                .contains("TOO_MANY_REQUESTS"));

        verifyNoInteractions(chain);
    }

    @Test
    void malformedJsonStillCounts() throws Exception {
        var request = new MockHttpServletRequest(
                "POST", "/api/auth/login");

        request.setContentType("application/json");
        request.setContent("{broken".getBytes());

        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);

        filter.doFilter(request, response, chain);

        verify(service).checkIp(request.getRemoteAddr());
        verify(chain).doFilter(request, response);
    }

    @Test
    void otherEndpointsAreNotLimited() throws Exception {
        var request = new MockHttpServletRequest(
                "GET", "/api/v1/products");
        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);

        filter.doFilter(request, response, chain);

        verifyNoInteractions(service);
        verify(chain).doFilter(request, response);
    }

    @Test
    void getLoginDoesNotConsumeLimit() throws Exception {
        var request = new MockHttpServletRequest(
                "GET", "/api/auth/login");
        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);

        filter.doFilter(request, response, chain);

        verifyNoInteractions(service);
        verify(chain).doFilter(request, response);
    }
}
