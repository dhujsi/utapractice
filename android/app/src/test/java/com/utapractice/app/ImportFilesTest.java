package com.utapractice.app;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

import static org.junit.Assert.*;

public class ImportFilesTest {
    @Rule public TemporaryFolder folder = new TemporaryFolder();

    @Test public void emptyAudioIsRejectedWithoutCreatingFiles() throws Exception {
        File audio = file("song.bin");
        IOException error = assertThrows(IOException.class, () ->
            ImportFiles.importAudio(audio, stream(""), new File[0], size -> fail("Empty audio committed")));
        assertTrue(error.getMessage().contains("空"));
        assertFalse(audio.exists());
        assertNoTemporaryFiles();
    }

    @Test public void interruptedReadLeavesNoAudioAndCanBeRetried() throws Exception {
        File audio = file("song.bin");
        InputStream broken = new InputStream() {
            private int reads;
            @Override public int read() throws IOException {
                if (++reads > 3) throw new IOException("provider read failed");
                return 42;
            }
        };
        assertThrows(IOException.class, () ->
            ImportFiles.importAudio(audio, broken, new File[0], size -> fail("Partial audio committed")));
        assertFalse(audio.exists());
        ImportFiles.importAudio(audio, stream("complete audio"), new File[0], size -> {});
        assertEquals("complete audio", read(audio));
        assertNoTemporaryFiles();
    }

    @Test public void failedCommitRestoresLyricsAndIndexAndAllowsRetry() throws Exception {
        File audio = file("song.bin");
        File lyrics = file("song.json");
        File index = file("songs.json");
        File mime = file("song.mime");
        write(lyrics, "original lyrics and artist");
        write(index, "original library");
        File[] metadata = {mime, lyrics, index};

        assertThrows(IOException.class, () -> ImportFiles.importAudio(audio, stream("new audio"), metadata, size -> {
            write(mime, "audio/wav");
            write(lyrics, "changed lyrics metadata");
            write(index, "partly written index");
            throw new IOException("disk write failed");
        }));

        assertFalse(audio.exists());
        assertFalse(mime.exists());
        assertEquals("original lyrics and artist", read(lyrics));
        assertEquals("original library", read(index));
        ImportFiles.importAudio(audio, stream("retry audio"), metadata, size -> {
            write(mime, "audio/wav");
            write(index, "committed library");
        });
        assertEquals("retry audio", read(audio));
        assertEquals("original lyrics and artist", read(lyrics));
        assertEquals("committed library", read(index));
        assertNoTemporaryFiles();
    }

    @Test public void successfulImportCommitsAudioAndMetadata() throws Exception {
        File audio = file("song.bin");
        File mime = file("song.mime");
        ImportFiles.importAudio(audio, stream("audio bytes"), new File[]{mime}, size -> {
            assertEquals(11, size);
            assertEquals("audio bytes", read(audio));
            write(mime, "audio/flac");
        });
        assertEquals("audio bytes", read(audio));
        assertEquals("audio/flac", read(mime));
        assertNoTemporaryFiles();
    }

    @Test public void sourceCloseFailureDoesNotCommitAudio() throws Exception {
        File audio = file("song.bin");
        InputStream input = new ByteArrayInputStream(new byte[]{1, 2, 3}) {
            @Override public void close() throws IOException { throw new IOException("provider close failed"); }
        };
        assertThrows(IOException.class, () -> ImportFiles.importAudio(audio, input, new File[0], size -> {}));
        assertFalse(audio.exists());
        assertNoTemporaryFiles();
    }

    @Test public void existingAudioAndMetadataAreNeverOverwritten() throws Exception {
        File audio = file("song.bin");
        File metadata = file("song.json");
        write(audio, "existing audio");
        write(metadata, "existing lyrics");
        assertThrows(IOException.class, () -> ImportFiles.importAudio(audio, stream("replacement"), new File[]{metadata}, size ->
            write(metadata, "replacement lyrics")));
        assertEquals("existing audio", read(audio));
        assertEquals("existing lyrics", read(metadata));
        assertNoTemporaryFiles();
    }

    @Test public void staleEmptyAudioCanBeReplaced() throws Exception {
        File audio = file("song.bin");
        write(audio, "");
        assertFalse(ImportFiles.hasAudio(audio));
        ImportFiles.importAudio(audio, stream("valid audio"), new File[0], size -> {});
        assertTrue(ImportFiles.hasAudio(audio));
        assertEquals("valid audio", read(audio));
        assertNoTemporaryFiles();
    }

    @Test public void failedLyricsUpdateRestoresOriginalMetadata() throws Exception {
        File song = file("song.json");
        File index = file("songs.json");
        write(song, "original audio metadata");
        write(index, "original index");
        assertThrows(IOException.class, () -> ImportFiles.update(new File[]{song, index}, () -> {
            write(song, "imported lyrics");
            throw new IOException("index update failed");
        }));
        assertEquals("original audio metadata", read(song));
        assertEquals("original index", read(index));
        assertNoTemporaryFiles();
    }

    @Test public void backupFailureDoesNotModifyOtherFiles() throws Exception {
        File song = file("song.json");
        File invalidIndex = folder.newFolder("songs.json");
        write(song, "original lyrics");
        assertThrows(IOException.class, () -> ImportFiles.update(new File[]{song, invalidIndex}, () ->
            write(song, "must not commit")));
        assertEquals("original lyrics", read(song));
        assertTrue(invalidIndex.isDirectory());
        assertNoTemporaryFiles();
    }

    private File file(String name) { return new File(folder.getRoot(), name); }
    private InputStream stream(String value) { return new ByteArrayInputStream(value.getBytes(StandardCharsets.UTF_8)); }
    private void write(File file, String value) throws IOException { Files.write(file.toPath(), value.getBytes(StandardCharsets.UTF_8)); }
    private String read(File file) throws IOException { return new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8); }
    private void assertNoTemporaryFiles() {
        for (File child : folder.getRoot().listFiles()) assertFalse("Unexpected temporary file: " + child, child.getName().startsWith("."));
    }
}
