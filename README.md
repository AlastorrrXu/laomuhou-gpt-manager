# 老母猴 GPT 管理站

一个认真执行“每撕咬一次饲养员，暂停 GPT 7 天，处罚可叠加”规则的全栈管理网站。

在线站点：<https://laomuhou-gpt-manager.workspace-670212.chatgpt.site>

## 功能

- 公开查看当前 GPT 使用资格、累计撕咬次数和停用期限
- 老母猴无需密码即可提交 GPT 使用申请
- 自动保存申请编号，并查询最近申请的审批状态
- 管理员密码登录（服务端校验、HttpOnly 签名会话 Cookie）
- 管理员记录撕咬事件，每次自动追加 7 天停用期
- 管理员批准或驳回申请；停用期内禁止批准
- D1 持久化撕咬档案、申请和审批记录
- 响应式中文界面，支持键盘、触摸和窄屏设备

## 规则逻辑

第一次撕咬从事件发生时间起停用 7 天。如果新的撕咬发生时仍在停用期，则从当前停用截止时间继续追加 7 天；如果此前停用期已经结束，则从新事件发生时间重新计算 7 天。

```text
第 1 次撕咬：事件时间 + 7 天
第 N 次撕咬：max（事件时间，当前停用截止时间）+ 7 天
```

老母猴始终可以递交申请，但只有在停用期结束后，管理员才能批准。

## 技术栈

- React 19 + Next.js App Router API
- Vinext / Cloudflare Worker
- Cloudflare D1 + Drizzle ORM
- 原生 CSS 响应式设计

## 本地运行

需要 Node.js `>=22.13.0`。

```bash
npm ci
cp .env.example .env
npm run db:generate
npm run dev
```

在 `.env` 中设置：

```dotenv
ADMIN_PASSWORD=你的强密码
ADMIN_SESSION_SECRET=至少32位的随机字符串
```

生产环境请把这两个值设置为托管平台的加密环境变量，不要提交 `.env`。

## 数据结构

- `bite_events`：被咬饲养员、程度、发生时间、情况说明
- `applications`：申请编号、用途、时长、理由、承诺、审批状态与备注

数据库迁移位于 `drizzle/`。修改 `db/schema.ts` 后运行：

```bash
npm run db:generate
```

## 安全说明

- 管理员密码只在服务端读取和校验
- 登录成功后使用带 HMAC 签名、12 小时有效期的 HttpOnly Cookie
- 管理写操作会验证会话与同源请求
- 公开申请编号使用 64 位随机值，避免顺序枚举
- 如果本项目用于真实动物管理，发生咬伤时应优先处理伤口，并联系兽医或动物行为专业人员

## 部署

这是带服务端 API 与 D1 数据库的全栈应用，不能只作为纯静态 GitHub Pages 站点运行。可部署到支持 Cloudflare Worker 与 D1 的平台；仓库用于版本管理和协作。
