# Before the Label

*A shared space for looking at art. Take all the time you need.*
Final project for **The Internet of Care**, Cecilia Yuan.

Visitors choose one of ten artworks without seeing titles or names, look at it for as long as they like, choose the detail they noticed first, and answer three questions adapted from Visual Thinking Strategies. What they see next depends on the mode they chose (top right, switchable at any time):

| Mode | Reveal step shows |
|---|---|
| Just Looking | only your own detail and words (saved to your notebook) |
| Shared Eyes | an inbox of other visitors' details and words, stored in a shared database; selecting one shows where it sits in the whole work. No likes, no ranking |
| The Label | tombstone, label, context and 3–4 numbered expert hotspots |

Then: *What do you notice now?* The visitor chooses a second detail, and the two observations appear side by side. **My Notebook** collects everything a visitor wrote. The **Label** button (bottom right) opens the museum label at any time.

## Files

```
index.html            page shell
css/style.css         all styling
js/app.js             pages, modes, crop interaction, zoom, inbox
js/store.js           shared database (Supabase REST) + personal notebook (localStorage)
data/artworks.js      the ten works: tombstone, label, context, hotspots, sources
config.js             your Supabase URL + key
supabase/schema.sql   database table + security rules
images/               the ten images (from the project's photo folder)
```

Plain HTML/CSS/JavaScript, no framework and no build step.

---

## 上线步骤（中文）

### 1. 建共享数据库（Supabase，免费，约 10 分钟）
没填数据库之前，网站是 **Demo 模式**：顶部有黄色提示条，回答只存在当前浏览器。

1. 打开 https://supabase.com ，用 GitHub 登录，点 **New project**（名字比如 `before-the-label`，区域选 East US，随便设一个数据库密码）。
2. 项目建好后，左侧 **SQL Editor → New query**，把 `supabase/schema.sql` 全部内容粘进去，点 **Run**，看到 Success 即可。
3. 左侧 **Project Settings → API Keys / Data API**，复制 **Project URL** 和 **anon / publishable key**。
4. 打开 `config.js`，填进去：
   ```js
   window.BTL_CONFIG = {
     supabaseUrl: "https://xxxx.supabase.co",
     supabaseAnonKey: "你复制的 key"
   };
   ```
   这个 key 本来就是公开用的。`schema.sql` 里的权限规则保证访客只能**读取**和**新增**回答，不能改或删别人的。
5. 打开网站提交一条回答，用另一个浏览器（或手机）打开同一幅画的 Shared Eyes，确认能看到。

**审核：**Supabase 左侧 **Table Editor → observations**，把某条的 `hidden` 改成 `true`，它就会从网站上消失。

### 2. 发布到 GitHub Pages
1. GitHub 新建一个 public 仓库（比如 `before-the-label`），把这个文件夹里的所有文件上传（网页上 **Add file → Upload files** 直接拖进去就行）。
2. 仓库 **Settings → Pages**：Source 选 **Deploy from a branch**，分支 `main`，文件夹 `/ (root)`，保存。
3. 一两分钟后网址是 `https://<你的用户名>.github.io/before-the-label/`。

### 本地预览
直接双击 `index.html` 也能打开。
