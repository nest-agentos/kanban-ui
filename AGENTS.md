# @nestos/kanban-ui

独立的原生 DOM 看板界面模块。通过 KanbanClient 消费后台能力，保持本地与远程客户端使用相同契约。

- 生产源码仅允许依赖 @nestos/kanban/contracts、@nestos/ui-common 与 @nestos/mdxeditor（只读 Markdown 渲染）；不得导入 Kanban 后台实现、VFS、Session、Kernel、NestOS 应用包或 Node I/O。
- 领域准入、权限、执行、恢复和删除协调由后台负责；UI 展示返回的状态、操作和安全错误原因。
- 文案、图标、导航、窗口和主题由宿主按实例注入。模板使用转义后的数据；不得记录正文、完整参数、凭据或令牌。
- 草稿和稳定操作身份在刷新、隐藏、重试期间保留；轮询、监听及宿主插槽必须随实例销毁释放。
- 通过 src/random.ts 生成浏览器兼容 UUID，并覆盖原生 randomUUID 缺失和抛错的场景。
- 共享契约和纯函数从 @nestos/kanban/contracts 的公开入口导入；不转出后台 API，不复制领域规则。
- 使用 pnpm typecheck、pnpm test、pnpm build 验证。发布入口仅包根和 /style.css。
