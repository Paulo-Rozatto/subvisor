package com.subvisor.server;

import lombok.extern.slf4j.Slf4j;
import nu.pattern.OpenCV;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

@SpringBootApplication
@Slf4j
public class App implements WebMvcConfigurer {
    public static String DATA_DIR_PATH = getOrCreateDataDirs();

    private static String getOrCreateDataDirs() {
        final String homePath = System.getProperty("user.home");
        final String rootDataDir = Paths.get(homePath, "subvisor").toString();
        final Path datasetsDir = Paths.get(rootDataDir, "datasets");
        final Path checkpointsDir = Paths.get(rootDataDir, "checkpoints");
        final Path logsDir = Paths.get(rootDataDir, "logs");

        try {
            Files.createDirectories(datasetsDir);
            Files.createDirectories(checkpointsDir);
            Files.createDirectories(logsDir);
            return rootDataDir;
        } catch (IOException e) {
            log.error("Failed to create data directories under {}", rootDataDir, e);
            throw new RuntimeException(e);
        }
    }

    public static void main(String[] args) {
        OpenCV.loadLocally();

        DATA_DIR_PATH = getOrCreateDataDirs();

        System.setProperty("LOG_DIR", Paths.get(DATA_DIR_PATH, "logs").toString());

        boolean headlessRequested = Boolean.getBoolean("java.awt.headless");
        ConfigurableApplicationContext context = new SpringApplicationBuilder(App.class)
                .headless(headlessRequested)
                .run(args);

        String port = context.getEnvironment().getProperty("local.server.port",
                context.getEnvironment().getProperty("server.port", "8080"));
        String url = "http://localhost:" + port + "/";
        log.info("App running at {}", url);

        if (!headlessRequested) {
            setupSystemTray(context, url);
            openBrowser(url);
        }
    }

    private static void openBrowser(String url) {
        try {
            if (!GraphicsEnvironment.isHeadless()
                    && Desktop.isDesktopSupported()
                    && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
                Desktop.getDesktop().browse(new URI(url));
                log.info("Opened browser at: {}", url);
                return;
            }
        } catch (Exception e) {
            log.warn("Desktop.browse failed, trying OS launcher fallback.", e);
        }

        try {
            String os = System.getProperty("os.name", "").toLowerCase();
            if (os.contains("nix") || os.contains("nux")) {
                new ProcessBuilder("xdg-open", url).start();
                log.info("Opened browser via xdg-open at: {}", url);
            } else if (os.contains("mac")) {
                new ProcessBuilder("open", url).start();
                log.info("Opened browser via open at: {}", url);
            } else if (os.contains("win")) {
                new ProcessBuilder("rundll32", "url.dll,FileProtocolHandler", url).start();
                log.info("Opened browser via rundll32 at: {}", url);
            }
        } catch (Exception e) {
            log.error("Failed to open browser at {}.", url, e);
        }
    }

    private static void setupSystemTray(ConfigurableApplicationContext context, String url) {
        try {
            if (GraphicsEnvironment.isHeadless() || !SystemTray.isSupported()) {
                return;
            }

            SystemTray tray = SystemTray.getSystemTray();
            Image iconImage = loadTrayIcon();
            PopupMenu popup = new PopupMenu();

            MenuItem openItem = new MenuItem("Abrir Subvisor no navegador");
            openItem.addActionListener(e -> openBrowser(url));

            MenuItem exitItem = new MenuItem("Encerrar Subvisor");
            exitItem.addActionListener(e -> {
                log.info("Shutdown requested from system tray.");
                int exitCode = SpringApplication.exit(context, () -> 0);
                System.exit(exitCode);
            });

            popup.add(openItem);
            popup.addSeparator();
            popup.add(exitItem);

            TrayIcon trayIcon = new TrayIcon(iconImage, "Subvisor", popup);
            trayIcon.setImageAutoSize(true);
            trayIcon.addActionListener(e -> openBrowser(url));

            tray.add(trayIcon);
            log.info("System tray icon initialized.");
        } catch (Exception e) {
            log.warn("System tray unavailable: {}", e.getMessage());
        }
    }

    private static Image loadTrayIcon() {
        try (InputStream is = App.class.getResourceAsStream("/static/markinho16.png")) {
            if (is != null) {
                BufferedImage img = ImageIO.read(is);
                if (img != null) {
                    return img;
                }
            }
        } catch (IOException ignored) {
            // fallback below
        }

        BufferedImage fallback = new BufferedImage(16, 16, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = fallback.createGraphics();
        g.setColor(new Color(0x00, 0x00, 0x4d));
        g.fillOval(0, 0, 15, 15);
        g.setColor(new Color(0x38, 0xcb, 0x0b));
        g.fillOval(4, 4, 7, 7);
        g.dispose();
        return fallback;
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        String datasetPath = Paths.get(DATA_DIR_PATH, "datasets").toString();

        log.info("Serving datasets from {}", datasetPath);
        registry.addResourceHandler("/datasets/**")
                .addResourceLocations("file:" + datasetPath + "/")
                .setCachePeriod(0);
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/**")
                .allowedOrigins("*");
    }

}
