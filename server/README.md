# Subvisor API
Back-end of Subvisor tool

## Versions
- **Java 17 (JDK, LTS)** — compiled targeting Java 17; Gradle 8.14.8 runs on JDK 17 through 24
- Gradle 8.14.8 (use the wrapper `./gradlew`, no manual install needed)
- Spring Boot 3.5.16

## Build and Run project
In order to run

```./gradlew bootRun```

In order to build

```./gradlew build```

In order to build the standalone desktop packages (no terminal required, embedded frontend + JVM runtime via `jpackage`):

```./gradlew packageAll```

Outputs in `server/build/dist/`:
- `Subvisor/` (`app-image`, run `Subvisor/bin/Subvisor`)
- `subvisor_1.0.0-1_amd64.deb` (Debian/Ubuntu installer with desktop menu entry)

See the [root README](../README.md) for the full setup (frontend, ONNX models and data folders).
