package com.subvisor.server.api;

import com.subvisor.server.App;
import com.subvisor.server.models.ConfigUpdateMessage;
import com.subvisor.server.models.DatasetInfo;
import com.subvisor.server.models.DirectoryInfo;
import com.subvisor.server.neuralnetwork.Embeddings;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.io.FileUtils;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.BufferedWriter;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Stream;

// todo: Currently, navigation works in paths and it shouldn't (../), so sanitize paths passed

@RestController
@RequestMapping("/api/datasets")
@CrossOrigin(origins = {"http://localhost:1234", "http://localhost:8080"})
@Slf4j
public class DatasetApi {
    private static final Path DATASETS_PATH = Paths.get(App.DATA_DIR_PATH, "datasets");
    private final ConcurrentHashMap<String, ReentrantLock> locks = new ConcurrentHashMap<>();

    @GetMapping("/list")
    public ResponseEntity<DirectoryInfo> listDatasetDirs() {
        String path = DATASETS_PATH.toString();
        File[] dirs = new File(path).listFiles(File::isDirectory);
        File[] files = new File(path).listFiles(File::isFile);

        List<String> dirList = dirs == null ? List.of() : Arrays.stream(dirs).map(File::getName).sorted().toList();
        List<String> fileList = files == null ? List.of() : Arrays.stream(files).map(File::getName).sorted().toList();

        return ResponseEntity.ok(new DirectoryInfo(dirList, fileList));
    }

//    @GetMapping("/dir")
//    public ResponseEntity<DirectoryInfo> getDataset(@RequestParam String path) {
//        String realPath = Paths.get(DATASETS_PATH.toString(), path).toString();
//        File[] dirs = new File(realPath).listFiles(File::isDirectory);
//        File[] files = new File(realPath).listFiles(File::isFile);
//
//        List<String> dirList = dirs == null ? List.of() : Arrays.stream(dirs)
//                .map(file -> DATASETS_PATH.relativize(file.toPath()).toString())
//                .sorted()
//                .toList();
//
//        List<String> fileList = files == null ? List.of() : Arrays.stream(files)
//                .map(file -> DATASETS_PATH.relativize(file.toPath()).toString())
//                .sorted()
//                .toList();
//
//        return ResponseEntity.ok(new DirectoryInfo(dirList, fileList));
//    }

    @GetMapping("/dir")
    public ResponseEntity<DirectoryInfo> getDataset(@RequestParam String path) {
        String realPath = Paths.get(DATASETS_PATH.toString(), path).toString();
        File[] dirs = new File(realPath).listFiles(File::isDirectory);
        File[] files = new File(realPath).listFiles(File::isFile);

        List<String> dirList = dirs == null ? List.of() : Arrays.stream(dirs).map(File::getName).sorted().toList();
        List<String> fileList = files == null ? List.of() : Arrays.stream(files).map(File::getName).sorted().toList();

        return ResponseEntity.ok(new DirectoryInfo(dirList, fileList));
    }


    @GetMapping(value = "/annotation", produces = "application/xml")
    public ResponseEntity<String> getAnnotation(String path, String fileName) {
        try {
            Path realPath = Paths.get(DATASETS_PATH.toString(), path);

            try (Stream<Path> stream = Files.walk(realPath)) {
                Path filePath = stream
                        .filter(Files::isRegularFile)
                        .filter(pth -> pth.toString().endsWith(".xml"))
                        .sorted((p1, p2) -> p1.toString().compareToIgnoreCase(p2.toString()))
                        .filter(fp -> fp.getFileName().toString().equals(fileName))
                        .findFirst()
                        .orElse(null);

                if (filePath != null) {
                    String fileContent = new String(Files.readAllBytes(filePath));
                    return ResponseEntity.ok(fileContent);
                } else {
                    return ResponseEntity
                            .status(HttpStatus.NOT_FOUND)
                            .body("Annotation not found.");
                }
            }

        } catch (IOException e) {
            log.error("Failed to fetch file {} at path {}", fileName, path, e);
            return ResponseEntity
                    .status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body("An error occurred.");
        }
    }

    @GetMapping("/dataset-info")
    public ResponseEntity<DatasetInfo> getImageList(@RequestParam String path) {
        String realPath = Paths.get(DATASETS_PATH.toString(), path).toString();
        File[] images = new File(realPath).listFiles(file -> file.getName().matches(".*\\.(?:jpe?g|png|webp)$"));

        if (images == null) {
            log.warn("No images found at {}.", realPath);
            return ResponseEntity.
                    status(HttpStatus.NOT_FOUND)
                    .body(null);
        }

        List<String> imagesList = Arrays.stream(images)
                .map(File::getName)
                .sorted()
                .toList();

        Path configPath = resolveConfigPath(path);
        File configFile = configPath.toFile();
        String configs = "";

        if (configFile.isFile() && !configFile.isDirectory()) {
            try {
                configs = FileUtils.readFileToString(configFile, StandardCharsets.UTF_8);
            } catch (IOException e) {
                log.error("Failed to fetch config file {} at path {}", configFile, path, e);
                return ResponseEntity
                        .status(HttpStatus.NOT_FOUND)
                        .body(null);
            }
        }

        Embeddings.clearCache();

        return ResponseEntity.ok(new DatasetInfo(configs, imagesList));
    }

    // todo: should be temporary i think
    @GetMapping("/open")
    public ResponseEntity<Boolean> openDatasetFolder(@RequestParam String path) {
        String folderPath = Paths.get(DATASETS_PATH.toString(), path).toString();
        File file = new File(folderPath);

        if (!file.exists() || !file.isDirectory()) {
            log.error("Invalid folder path: {}.", path);
            return ResponseEntity
                    .status(HttpStatus.BAD_REQUEST)
                    .body(false);
        }

        try {
            String os = System.getProperty("os.name").toLowerCase();

            if (os.contains("win")) {
                // Windows
                Runtime.getRuntime().exec("explorer.exe " + folderPath);
            } else if (os.contains("mac")) {
                // macOS
                Runtime.getRuntime().exec("open " + folderPath);
            } else if (os.contains("nix") || os.contains("nux")) {
                // Linux
                Runtime.getRuntime().exec("xdg-open " + folderPath);
            } else {
                log.error("Unsupported operating system.");
            }
        } catch (IOException e) {
            log.error("Failed to open file system at path {}.", path, e);
            return ResponseEntity
                    .status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(false);
        }
        return ResponseEntity.ok(true);
    }

    // todo: the file content should actually be only the points, whe should make the file formatting in the backend
    @PostMapping("/save-annotation")
    public void saveAnnotation(@RequestBody Map<String, String> payload) {
        // todo: change it to a class or serializer
        String path = payload.get("path");
        String className = payload.get("className");
        String fileName = payload.get("fileName");
        String fileContent = payload.get("fileContent");
        // can it be exploited?
        Path dirPath = Paths.get(DATASETS_PATH.toString(), path, className);
        try {
            log.info("Saving annotation file '{}' at path {}", fileName, path);
            Files.createDirectories(dirPath);
            Path filePath = dirPath.resolve(fileName);
            try (BufferedWriter bw = Files.newBufferedWriter(filePath, StandardCharsets.UTF_8)) {
                bw.write(fileContent);
            }
        } catch (IOException e) {
            log.error("An error occurred when trying to save annotation '{}' at path '{}'", fileName, path, e);
        }

    }

    @PostMapping("/save-config")
    public void saveConfig(@RequestBody ConfigUpdateMessage payload) {
        String configPath = resolveConfigPath(payload.path()).toString();
        File configFile = new File(configPath);

        ReentrantLock lock = locks.computeIfAbsent(configPath, k -> new ReentrantLock());
        lock.lock();
        try {
            log.info("Saving config file at {}.", configPath);
            FileUtils.writeStringToFile(configFile, payload.configString(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            log.error("An error occurred when trying to save config at path {}", configPath, e);
        } finally {
            lock.unlock();
        }
    }

    static Path resolveConfigPath(String path) {
        if (path == null || path.trim().isEmpty()) {
            return DATASETS_PATH.resolve("config.json");
        }
        Path parsed = Paths.get(path.trim());
        if (parsed.getNameCount() == 0) {
            return DATASETS_PATH.resolve("config.json");
        }
        String firstSegment = parsed.getName(0).toString();
        if (firstSegment.isEmpty()) {
            return DATASETS_PATH.resolve("config.json");
        }
        return DATASETS_PATH.resolve(firstSegment).resolve("config.json");
    }

    /**
     * Saves an exported .zip into a folder chosen by the user (instead of the browser's downloads folder).
     * Returns the absolute path of the written file.
     */
    @PostMapping("/export")
    public ResponseEntity<String> exportZip(@RequestParam String dir,
                                            @RequestParam String fileName,
                                            @RequestBody byte[] content) {
        if (fileName.contains("/") || fileName.contains("\\") || fileName.contains("..")
                || !fileName.toLowerCase().endsWith(".zip")) {
            log.warn("Invalid export file name '{}'.", fileName);
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Nome de arquivo inválido.");
        }

        String rawDir = dir.trim();
        if (rawDir.equals("~") || rawDir.startsWith("~/") || rawDir.startsWith("~\\")) {
            rawDir = System.getProperty("user.home") + rawDir.substring(1);
        }

        Path targetDir;
        try {
            targetDir = Paths.get(rawDir);
        } catch (InvalidPathException e) {
            log.warn("Invalid export directory '{}'.", dir);
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Pasta de exportação inválida.");
        }

        if (rawDir.isEmpty() || !targetDir.isAbsolute()) {
            log.warn("Export directory '{}' is not an absolute path.", dir);
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body("Informe o caminho completo da pasta (ex.: /home/usuario/anotacoes ou ~/anotacoes).");
        }

        targetDir = targetDir.normalize();

        try {
            Files.createDirectories(targetDir);
            Path target = uniqueFile(targetDir, fileName);
            Files.write(target, content, StandardOpenOption.CREATE_NEW);
            log.info("Exported {} bytes to {}.", content.length, target);
            return ResponseEntity.ok(target.toString());
        } catch (IOException e) {
            log.error("Failed to export '{}' to {}.", fileName, targetDir, e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body("Não foi possível gravar na pasta informada.");
        }
    }

    // never overwrites an existing export: "name.zip", "name (1).zip", "name (2).zip"...
    private static Path uniqueFile(Path dir, String fileName) {
        Path candidate = dir.resolve(fileName);
        String base = fileName.substring(0, fileName.length() - ".zip".length());

        for (int i = 1; Files.exists(candidate); i++) {
            candidate = dir.resolve(base + " (" + i + ").zip");
        }
        return candidate;
    }
}
