package com.subvisor.server.api;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DatasetApiExportTest {
    private final DatasetApi api = new DatasetApi();
    private final byte[] content = "zip-bytes".getBytes(StandardCharsets.UTF_8);

    @TempDir
    Path tmp;

    @Test
    void writesZipIntoChosenFolderCreatingIt() throws IOException {
        Path dir = tmp.resolve("nested/exports");

        ResponseEntity<String> response = api.exportZip(dir.toString(), "leaf.zip", content);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(dir.resolve("leaf.zip").toString(), response.getBody());
        assertArrayEquals(content, Files.readAllBytes(dir.resolve("leaf.zip")));
    }

    @Test
    void neverOverwritesExistingExports() throws IOException {
        api.exportZip(tmp.toString(), "leaf.zip", content);
        api.exportZip(tmp.toString(), "leaf.zip", content);
        ResponseEntity<String> third = api.exportZip(tmp.toString(), "leaf.zip", content);

        assertTrue(Files.exists(tmp.resolve("leaf.zip")));
        assertTrue(Files.exists(tmp.resolve("leaf (1).zip")));
        assertEquals(tmp.resolve("leaf (2).zip").toString(), third.getBody());
    }

    @Test
    void expandsHomeShortcut() throws IOException {
        // "~" only expands to user.home; use a sub folder name that is cleaned up afterwards
        Path dir = Path.of(System.getProperty("user.home"), ".subvisor-export-test-" + System.nanoTime());
        try {
            ResponseEntity<String> response = api.exportZip("~/" + dir.getFileName(), "a.zip", content);

            assertEquals(HttpStatus.OK, response.getStatusCode());
            assertTrue(Files.exists(dir.resolve("a.zip")));
        } finally {
            Files.deleteIfExists(dir.resolve("a.zip"));
            Files.deleteIfExists(dir);
        }
    }

    @Test
    void rejectsRelativeAndBlankFolders() {
        assertEquals(HttpStatus.BAD_REQUEST, api.exportZip("relative/dir", "a.zip", content).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, api.exportZip("   ", "a.zip", content).getStatusCode());
    }

    @Test
    void rejectsUnsafeFileNames() {
        for (String name : new String[]{"../evil.zip", "a/b.zip", "a\\b.zip", "notzip.txt", "evil.zip.sh"}) {
            ResponseEntity<String> response = api.exportZip(tmp.toString(), name, content);

            assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode(), name);
        }
        assertFalse(Files.exists(tmp.resolve("evil.zip")));
    }

    @Test
    void resolvesRootAndSubfolderConfigPathsSafely() {
        Path rootConfig = DatasetApi.resolveConfigPath("/");
        Path emptyConfig = DatasetApi.resolveConfigPath("");
        Path nestedConfig = DatasetApi.resolveConfigPath("/meu-dataset/subpasta/");

        assertEquals(rootConfig, emptyConfig);
        assertTrue(rootConfig.endsWith(Path.of("datasets", "config.json")));
        assertTrue(nestedConfig.endsWith(Path.of("datasets", "meu-dataset", "config.json")));
    }
}
