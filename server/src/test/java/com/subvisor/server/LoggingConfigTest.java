package com.subvisor.server;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.joran.JoranConfigurator;
import ch.qos.logback.classic.util.LogbackMDCAdapter;
import ch.qos.logback.core.rolling.RollingFileAppender;
import ch.qos.logback.core.rolling.SizeAndTimeBasedRollingPolicy;
import ch.qos.logback.core.status.Status;
import nu.pattern.OpenCV;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LoggingConfigTest {

    @TempDir
    Path tempDir;

    @Test
    void logbackConfigLoadsCleanlyAndWritesFormattedLogsWithDailyRolling() throws Exception {
        String previousLogDir = System.getProperty("LOG_DIR");
        LoggerContext context = new LoggerContext();
        try {
            System.setProperty("LOG_DIR", tempDir.toString());

            URL configUrl = getClass().getResource("/logback-spring.xml");
            assertNotNull(configUrl, "logback-spring.xml must exist on classpath");

            JoranConfigurator configurator = new JoranConfigurator();
            context.setMDCAdapter(new LogbackMDCAdapter());
            configurator.setContext(context);
            context.start();
            configurator.doConfigure(configUrl);

            List<Status> issues = context.getStatusManager().getCopyOfStatusList().stream()
                    .filter(status -> status.getLevel() >= Status.WARN)
                    .toList();
            assertTrue(issues.isEmpty(), "Expected no Logback warnings/errors, found: " + issues);

            Logger root = context.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);
            RollingFileAppender<?> fileAppender = assertInstanceOf(
                    RollingFileAppender.class,
                    root.getAppender("FILE")
            );
            Path expectedLogFile = tempDir.resolve("subvisor.log");
            assertEquals(expectedLogFile.toString(), fileAppender.getFile());

            SizeAndTimeBasedRollingPolicy<?> policy = assertInstanceOf(
                    SizeAndTimeBasedRollingPolicy.class,
                    fileAppender.getRollingPolicy()
            );
            assertTrue(policy.getFileNamePattern().contains("%d{yyyy-MM-dd}.%i.log"),
                    "Rolling policy should roll daily, not per minute");
            assertEquals(30, policy.getMaxHistory());

            Logger testLogger = context.getLogger(LoggingConfigTest.class);
            testLogger.error("Simulated failure", new IllegalStateException("boom"));
            context.stop();

            assertTrue(Files.exists(expectedLogFile), "subvisor.log should be created");
            String content = Files.readString(expectedLogFile);
            assertTrue(content.contains("ERROR"), "File log should include severity level, got: [" + content + "] statuses=" + context.getStatusManager().getCopyOfStatusList());
            assertTrue(content.contains("Simulated failure"), "File log should include message");
            assertTrue(content.contains("IllegalStateException: boom"), "File log should include exception stack trace");
        } finally {
            context.stop();
            if (previousLogDir == null) {
                System.clearProperty("LOG_DIR");
            } else {
                System.setProperty("LOG_DIR", previousLogDir);
            }
        }
    }

    @Test
    void openCvNativeLibraryLoadsLocally() {
        OpenCV.loadLocally();
        org.opencv.core.Mat mat = new org.opencv.core.Mat(2, 2, org.opencv.core.CvType.CV_8UC1);
        try {
            assertEquals(2, mat.rows());
            assertEquals(2, mat.cols());
        } finally {
            mat.release();
        }
    }
}
