package com.subvisor.server.api;

import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/app")
@CrossOrigin(origins = {"http://localhost:1234", "http://localhost:8080"})
@Slf4j
public class AppLifecycleApi {
    private static final Set<String> LOOPBACK_ADDRS = Set.of("127.0.0.1", "0:0:0:0:0:0:0:1", "::1");

    private final Runnable shutdownAction;

    @Autowired
    public AppLifecycleApi(ConfigurableApplicationContext context) {
        this(() -> {
            Thread shutdownThread = new Thread(() -> {
                try {
                    Thread.sleep(250);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
                int exitCode = SpringApplication.exit(context, () -> 0);
                System.exit(exitCode);
            }, "subvisor-shutdown");
            shutdownThread.setDaemon(false);
            shutdownThread.start();
        });
    }

    AppLifecycleApi(Runnable shutdownAction) {
        this.shutdownAction = shutdownAction;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, String>> health() {
        return ResponseEntity.ok(Map.of("status", "UP"));
    }

    @PostMapping("/shutdown")
    public ResponseEntity<String> shutdown(HttpServletRequest request) {
        String remoteAddr = request != null ? request.getRemoteAddr() : "127.0.0.1";
        if (remoteAddr != null && !LOOPBACK_ADDRS.contains(remoteAddr)) {
            log.warn("Rejected shutdown request from non-local address '{}'.", remoteAddr);
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body("Encerramento permitido apenas localmente.");
        }

        log.info("Shutdown requested via UI from {}. Stopping Subvisor...", remoteAddr);
        shutdownAction.run();
        return ResponseEntity.ok("Subvisor encerrando...");
    }
}
