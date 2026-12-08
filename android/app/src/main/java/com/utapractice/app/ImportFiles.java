package com.utapractice.app;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;

final class ImportFiles {
    interface Work { void run() throws Exception; }
    interface AudioCommit { void run(long size) throws Exception; }

    static boolean hasAudio(File audio) { return audio.isFile() && audio.length() > 0; }

    // Owns the provider stream and closes it before any library files are changed.
    static void importAudio(File audio, InputStream input, File[] metadata, AudioCommit commit) throws Exception {
        File temporary = null;
        try {
            try (InputStream source = input) {
                if (hasAudio(audio)) throw new IOException("这首歌已有音频，不能重复导入");
                if (source == null) throw new IOException("无法读取音频文件");
                temporary = File.createTempFile(".audio-", ".tmp", audio.getParentFile());
                copy(source, temporary);
                if (temporary.length() == 0) throw new IOException("音频文件为空，请选择有内容的音频文件");
            }
            File stagedAudio = temporary;
            File[] files = new File[metadata.length + 1];
            files[0] = audio;
            System.arraycopy(metadata, 0, files, 1, metadata.length);
            update(files, () -> {
                // Check again immediately before committing, including a concurrent import.
                if (hasAudio(audio)) throw new IOException("这首歌已有音频，不能重复导入");
                if (audio.exists() && !audio.delete()) throw new IOException("无法替换空音频缓存");
                if (!stagedAudio.renameTo(audio)) throw new IOException("无法保存导入音频");
                commit.run(audio.length());
            });
        } finally {
            if (temporary != null) temporary.delete();
        }
    }

    // The caller holds the library's write lock across snapshot, commit and rollback.
    static void update(File[] files, Work work) throws Exception {
        File[] backups = new File[files.length];
        boolean[] preserveBackup = new boolean[files.length];
        try {
            for (int index = 0; index < files.length; index++) {
                File file = files[index];
                if (!file.exists()) continue;
                if (!file.isFile()) throw new IOException("本地文件不可写：" + file.getName());
                backups[index] = File.createTempFile(".import-", ".bak", file.getParentFile());
                try (InputStream input = new FileInputStream(file)) { copy(input, backups[index]); }
            }
            try {
                work.run();
            } catch (Exception failure) {
                for (int index = files.length - 1; index >= 0; index--) {
                    try {
                        File target = files[index];
                        if (target.exists() && !target.delete()) throw new IOException("无法撤回导入：" + target.getName());
                        if (backups[index] != null && !backups[index].renameTo(target)) {
                            throw new IOException("无法恢复文件，原文件保留于：" + backups[index].getName());
                        }
                    } catch (IOException rollbackFailure) {
                        preserveBackup[index] = true;
                        failure.addSuppressed(rollbackFailure);
                    }
                }
                throw failure;
            }
        } finally {
            for (int index = 0; index < backups.length; index++) {
                if (backups[index] != null && !preserveBackup[index]) backups[index].delete();
            }
        }
    }

    private static void copy(InputStream input, File file) throws IOException {
        try (FileOutputStream output = new FileOutputStream(file)) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            output.flush();
            output.getFD().sync();
        }
    }
}
