import { WINDOWS_INSTALL_COMMAND, RELEASE_URL } from './local/release.js';
import { $, notice, run } from './ui.js';
export function setupInstall() {
 const windows = /Windows/i.test(navigator.userAgent);
 $('installCommand').textContent = windows ? WINDOWS_INSTALL_COMMAND : '当前发行包支持 Windows x64。其他系统请参考仓库中的源码安装说明。';
 $('installHint').textContent = windows ? 'Windows x64 · 在 PowerShell 中执行。安装 CLI 和共享 Skill 后，终端会提示配对。' : '此系统暂未提供自动安装命令，可查看源码安装说明。';
 $('copyInstall').hidden = !windows;
 $('releaseLink').href = windows ? RELEASE_URL : 'https://github.com/xallor-agent/linggo#快速开始';
 $('copyInstall').onclick = run(async () => { await navigator.clipboard.writeText(WINDOWS_INSTALL_COMMAND); notice('安装命令已复制，请在 PowerShell 中执行'); });
}
