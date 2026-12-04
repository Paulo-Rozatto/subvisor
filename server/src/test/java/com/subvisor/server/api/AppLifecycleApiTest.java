package com.subvisor.server.api;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AppLifecycleApiTest {

    @Test
    void healthEndpointReturnsUp() {
        AppLifecycleApi api = new AppLifecycleApi(() -> {});
        ResponseEntity<Map<String, String>> response = api.health();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("UP", response.getBody().get("status"));
    }

    @Test
    void shutdownAllowsLoopbackRequests() {
        AtomicBoolean called = new AtomicBoolean(false);
        AppLifecycleApi api = new AppLifecycleApi(() -> called.set(true));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("127.0.0.1");

        ResponseEntity<String> response = api.shutdown(request);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertTrue(called.get());
    }

    @Test
    void shutdownRejectsNonLoopbackRequests() {
        AtomicBoolean called = new AtomicBoolean(false);
        AppLifecycleApi api = new AppLifecycleApi(() -> called.set(true));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("192.168.1.50");

        ResponseEntity<String> response = api.shutdown(request);

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        assertFalse(called.get());
    }
}
