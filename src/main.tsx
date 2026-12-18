import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { initI18n } from "./i18n";
import { ipc } from "./shared/ipc";
import { installNativeContextMenuGuard } from "./shared/nativeContextMenu";
import { getThemePreference, getUiScheme } from "./shared/theme";
import "./styles.css";

// 首帧前写入界面风格与主题覆盖：缺省风格 A，主题为 system 时不写 data-theme（跟随系统）。
document.documentElement.dataset.uiScheme = getUiScheme();
const savedTheme = getThemePreference();
if (savedTheme !== "system") {
  document.documentElement.dataset.theme = savedTheme;
}

// 语言在首帧前同步就绪：本地镜像保证不闪变，settings.json 的权威值由 App 启动后校正。
initI18n();
// 禁用 WebView2/WebKit 默认页面右键菜单（如「另存为」「打印」「检查」），保留可编辑文本输入框内菜单。
installNativeContextMenuGuard();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 等 React 首帧绘制完成再显示窗口：主窗口在配置里是隐藏的，这样启动时既不会
// 先按默认尺寸闪一下，也不会露出 WebView2 未绘制前的白底。
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    void ipc.uiReady().catch(() => undefined);
  });
});
