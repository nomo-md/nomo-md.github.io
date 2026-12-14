# 代码签名政策

目前，Nomo 官网和 GitHub Releases 提供的 Windows 安装程序及便携版中的 nomo.exe 均未签名。Microsoft Store 版由商店单独分发。

## 下载与核对

Windows 可能会提示「未知发布者」，也可能阻止未签名的程序运行。遇到拦截时，建议改用 [Microsoft Store 中的 Nomo Markdown](https://apps.microsoft.com/detail/9p1g24gk650z)。请保持系统安全防护开启。

从[官网下载页](/download/)或 [GitHub Releases](https://github.com/nomo-md/nomo/releases) 获取直接下载版。核对版本和文件名后，可将本地文件的 SHA-256 与 GitHub 上对应发行文件的摘要进行比较。摘要一致说明文件与发布的副本相符，无法单独证明发布者身份。摘要不匹配时，请勿运行该文件。

## 谁负责发布

Nomo 采用 [AGPL-3.0-or-later](https://github.com/nomo-md/nomo/blob/master/LICENSE) 许可，不提供单独的商业授权。

- **代码维护** — 项目维护者负责源代码、依赖、打包脚本和发布流程。
- **代码审查** — 项目维护者审查外部贡献，尤其是影响构建、依赖和发布的改动。
- **签名审批** — 启用 Windows 代码签名后，仅 [@LIXianSenQwQ](https://github.com/LIXianSenQwQ) 有权审批签名请求。每次审批前须核对版本标签、源代码提交、构建记录和待签文件，再手动批准或拒绝请求。

## 构建与签名范围

正式版本由维护者推送版本标签触发。[GitHub Actions](https://github.com/nomo-md/nomo/actions/workflows/release.yml) 在 GitHub 托管的环境中从[公开源码](https://github.com/nomo-md/nomo)构建、测试和打包。发布流程会核对版本和发行文件，只有完整通过检查的版本才会发布。

Nomo 计划申请 [SignPath Foundation](https://signpath.org/) 的开源签名支持。目前尚未接入该服务。按[项目要求](https://signpath.org/terms)，启用签名前，所有团队成员须为 GitHub 和 SignPath 账户开启多因素认证。若获批准，将由 [SignPath.io](https://signpath.io/) 免费提供代码签名，证书由 SignPath Foundation 提供。届时签名的发布者名称将显示为 SignPath Foundation。

签名范围仅限从本项目源码构建的 Windows 正式发行文件，包括主程序、安装程序和卸载程序。便携版会打包已签名的主程序。第三方运行库保留原有签名，不使用本项目的签名权限重新签署。测试构建、外部提交的二进制文件和个人修改版不在签名范围内。

## 隐私与问题反馈

应用的本地存储、联网请求和数据管理方式见[隐私政策](/privacy/)。发现可疑下载或签名异常时，请在 [GitHub Issues](https://github.com/nomo-md/nomo/issues) 提供版本号、文件名、公开下载地址和系统提示。请隐去个人路径、令牌等敏感信息。
