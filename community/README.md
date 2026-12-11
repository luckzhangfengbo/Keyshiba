# KeyShiba 社区投稿目录

这里的每一份作品都是管理员审核通过后，从 GitHub Issue 自动归档进来的。前端广场只读由本目录生成的 `src/communityIndex.ts`。

## 目录结构

```
community/
  <slug>/
    pet.kspet      # 必填，KeyShiba 皮肤文件（≤ 8 MB）
    meta.json      # 必填，卡片信息
    preview.png    # 可选，预览图（≤ 5 MB）
```

- `slug`：小写字母/数字/连字符/下划线，以字母或数字开头，≤ 64 字。用 Issue 编号 + 英文名，例如 `42-strawberry-cat`。
- 每件作品一个独立目录，只**新增**，不要手改 `index`。审核脚本会检查 slug、必填字段、体积与 id 重复。

## meta.json 规范

```json
{
  "title": "草莓奶油三花猫",
  "author": "小柴",
  "authorUrl": "https://github.com/your-id",
  "description": "粉白软萌三花配浅蓝瞳，支持二创改花斑",
  "tags": ["三花", "粉色", "日常"],
  "createdAt": "2026-12-11",
  "issueUrl": "https://github.com/luckzhangfengbo/Keyshiba/issues/42"
}
```

- `title` 必填，≤ 40 字；`author` 必填；`description` 必填，≤ 180 字。
- `tags` 1–6 个；`createdAt` 为 `YYYY-MM-DD`；`issueUrl` 是审核用的 GitHub Issue 链接。

## 投稿与审核流程

1. 用户在工坊「投稿包」页下载 `*-submission.zip`，点「投稿到广场」打开预填好的 Issue 表单，把 zip 拖进附件提交。
2. 管理员在 GitHub 看到新 Issue（标签 `submission:pending`），试玩/检查作品。
3. 通过后给 Issue 打上 `submission:approved` 标签 → `community.yml` 自动下载附件、解包、写入本目录、重建索引、部署 Pages。
4. 不通过则回复原因并关掉 Issue，作品不会上架。
5. 撤回上架：删掉对应目录并重新跑 `node scripts/build-community-index.mjs`。

## 本地校验

```bash
node scripts/validate-community.mjs       # 校验所有投稿
node scripts/build-community-index.mjs    # 重建 src/communityIndex.ts
```
