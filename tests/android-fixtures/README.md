# 原生选择器验收素材

这是独立的测试 APK，只提供自制的 8 秒 WAV、空 WAV、UTF-8 BOM JSON 和 LRC。无网络权限，无普通 Activity，不读取用户文件；通过系统 DocumentsProvider 显示为“UtaPractice 验收素材”。不属于正式 APK 的构建依赖。

在仓库根目录使用与主应用相同的 SDK / JDK 构建，再仅安装到目标手机和用户：

```bash
./android/gradlew -p tests/android-fixtures assembleDebug
adb -s <目标序列号> install --user <当前用户ID> tests/android-fixtures/build/outputs/apk/debug/UtaPracticeImportFixtures-debug.apk
```

在播放器中打开原生文件选择器，在侧栏选择该来源，实际点选素材。记录成功/错误、歌库和播放状态；空文件必须拒绝，带 BOM 的 JSON 必须正常识别。验证失败后对同一歌名选择正常文件可重试。

验收完成卸载：`adb -s <目标序列号> uninstall com.utapractice.fixtures`。只清理自己创建的歌曲，不修改用户已有歌曲。
