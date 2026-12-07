<h1 align="center">Krs Glass</h1>

<p align="center"><b>把每个网站都变成 iOS 26 液态玻璃。</b><br>点一下就生效，真正的折射，什么都不用设置。</p>

<p align="center"><a href="README.md">English</a></p>

<p align="center"><img src="docs/demo.webp" alt="在 YouTube、Reddit 和 MDN 上按 Alt+G 切换 Krs Glass：顶栏变成悬浮玻璃胶囊，页面从下面滚过" width="760"></p>

<p align="center"><img src="docs/compare.jpg" alt="YouTube 和 MDN 开启 Krs Glass 前后对比：实心顶栏变成悬浮的玻璃胶囊，边缘弯折下面滚过的缩略图和文字" width="760"></p>

苹果把自家所有界面都重做了一遍，网页却没跟上。Krs Glass 在你自己的浏览器里补上这一步：它是一个 Chrome 插件，把任何网站的悬浮层重做成真正的液态玻璃。

- **顶栏变成悬浮玻璃胶囊。** YouTube、Reddit、Stack Overflow、淘宝、MDN：实心顶栏变透明，页面从下面滚过。
- **边缘真的会弯折光线。** 不是模糊滤镜。每块玻璃都有自己的 SVG 透镜，只弯折边缘，就像真的玻璃。
- **菜单、弹出框、对话框** 一打开就是玻璃。
- **按钮和搜索框变成胶囊形**，和 iOS 一样。
- **苹果系统字体**，可选。
- **自动适配浅色和深色。** 每条栏读自己的文字颜色，选能看清字的玻璃。
- **每个网站一个开关**，或按 Alt+G。关掉后网页完全恢复原样。

它从不移动网站的元素，只加几个属性和 CSS 变量，把玻璃画在网站自己的内容后面，所以网页功能不受影响。

## 安装

上架 Chrome 应用商店之前：

1. 下载本仓库（Code → Download ZIP）并解压。
2. 打开 `chrome://extensions`，打开右上角的「开发者模式」。
3. 点「加载已解压的扩展程序」，选择这个文件夹。

支持 Chrome、Edge、Brave、Arc、Opera 等所有 Chrome 内核浏览器，在这些浏览器里折射效果始终可用。

## 原理

- 用 `elementsFromPoint` 探测屏幕边缘，向上找最近的固定或吸顶元素，所以不需要扫描整个页面。
- 清掉网站原来的实心背景，用 `::before` 画玻璃胶囊、`::after` 画镜面亮边，放在网站自己的内容后面。
- 折射来自 [Krs UI](https://github.com/KrsKa98/krs-ui) 的透镜：一张 SVG 位移图，按尺寸生成一次、不逐帧计算，通过 `backdrop-filter` 生效。
- 如果网站的安全策略拦截了位移图，就退回不带折射的清透玻璃，不会显示错乱。

## 隐私

Krs Glass 不读取、不发送任何数据，没有网络请求，也没有统计。它只在 Chrome 同步存储里保存三个开关，以及你关闭了哪些网站。

## 基于 Krs UI

玻璃材质、透镜和 iOS 26 设计参数都来自 [Krs UI](https://github.com/KrsKa98/krs-ui)，一个网页液态玻璃组件库。自己做网站的话，直接用它。

## 致谢

Krs Glass 是独立项目，与苹果公司无关，未获其赞助或认可。Apple 是苹果公司的商标，Liquid Glass 是苹果对 iOS 26 设计材质的称呼。IOS 是思科（Cisco）在美国和其他国家的商标或注册商标，经授权使用。第三方网站截图仅作演示。

## 许可证

MIT © KrsKa
