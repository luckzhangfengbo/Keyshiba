#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 KeyShiba 宠物工坊图文手册（中文 + 英文 PDF）。

截图来自 scripts/manual-shots/（由 scripts/capture-manual-shots.mjs 截取）。
用法：python scripts/build-manual.py
输出：public/manual/keyshiba-workshop-zh.pdf / keyshiba-workshop-en.pdf
"""
import os
import re
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'scripts', 'manual-shots')
OUT = os.path.join(ROOT, 'public', 'manual')
os.makedirs(OUT, exist_ok=True)

if os.name == 'nt':
    FONT_DIR = 'C:\\Windows\\Fonts'
    HEI_NAME, BODY_NAME, BOLD_NAME = 'simhei.ttf', 'msyh.ttc', 'msyh.ttc'
    BODY_INDEX, BOLD_INDEX = 0, 1
else:
    FONT_DIR = '/System/Library/Fonts'
    HEI_NAME = BODY_NAME = BOLD_NAME = 'STHeiti Medium.ttc'
    BODY_INDEX, BOLD_INDEX = 1, 0

def font(name, size, index=0):
    return ImageFont.truetype(os.path.join(FONT_DIR, name), size, index=index)

HEI = lambda s: font(HEI_NAME, s, 0)              # 标题
MSYH = lambda s: font(BODY_NAME, s, BODY_INDEX)   # 正文
MSYH_B = lambda s: font(BOLD_NAME, s, BOLD_INDEX) # 粗体

PAGE_W, PAGE_H = 1600, 1320
MARGIN = 70
INK = (38, 34, 30)
SUB = (110, 100, 92)
ACCENT = (180, 83, 9)
LINE = (225, 218, 208)
BAND = (247, 242, 233)

# ---------- 文案 ----------
ZH = {
    'cover_title': 'KeyShiba 宠物工坊',
    'cover_sub': '图文使用手册',
    'cover_tag': '从捏猫到投稿的完整指南',
    'cover_meta': 'v1.1  ·  2026-12  ·  开源桌面打字伙伴',
    'toc_title': '目录',
    'intro_title': '产品介绍',
    'intro_paras': [
        'KeyShiba（码字柴）是一款开源、透明的桌面打字宠物。它会在你的桌面上陪你打字、眨眼、敲键盘，也能被捏成你喜欢的样子。',
        '「宠物工坊」从桌面菜单的「打开宠物工坊」进入，会在浏览器打开网页版；无需上传任何数据。你可以从零捏一只猫、精修部位、上传白底 PNG 做饰品、在键盘广场挑配色或自捏键鼠（造型 / 桌垫 / 分体 / 上传图片），点「保存」导出 .kspet，拖到桌面宠物身上即可换上。',
        '保存的 .kspet 可随时导回；复制 JSON 或 MCP 提示词能交给 AI 继续改。删除宠物时，随它带入的自定义键鼠主题会在没有其他猫引用时一并清理。社区投稿按宠物 / 配饰 / 键鼠三类分开审核、分开上架。',
        '本手册用截图串起每一项功能，并在最后给出完整示例链路：捏猫 → 捏饰品 / 配键鼠 → 精修 → 保存上桌或投稿 → 追踪审核。',
    ],
    'feature_title': '功能详解',
    'workflow_title': '完整示例：从捏猫到上架',
    'features': [
        ('fur', '毛色', ['主色、次色、胸腹、描边，以及耳朵、五官、四肢与爪的配色。', '每一项都能单独调，改动会实时反映在左侧预览里。']),
        ('pattern', '花纹', ['纯色、双色、虎斑、三花、重点色等款式一键切换。', '斑块位置、面罩、额桥、侧腹、条纹和尾纹可细调。']),
        ('shape', '脸型', ['圆脸、方脸、狐狸脸等轮廓，搭配耳型、耳距、坐姿与体型。', '拖动滑杆即可看到脸型和身材比例的变化。']),
        ('eyes', '眼睛', ['瞳色上下、瞳孔形状、大小与眼距都能调。', '支持圆瞳、竖瞳、星瞳，以及高光和半眯效果。']),
        ('tail', '尾巴', ['尾型、尾色、尾尖色、尾长自由组合。', '常规、卷尾、蓬松、短尾等款式都可直接切换。']),
        ('rig', '骨架', ['拖动猫身上的橙色手柄，调整头宽、耳距、腿长等比例。', '右侧三视图能检查转头时的花纹接缝，一键恢复默认体型。']),
        ('explode', '拆件', ['把整只猫拆成 12 个部位，点哪块就单独改哪块。', '支持叠色、清空、镜像，也可进入画板做精细编辑。']),
        ('paint', '画板', ['完整的透明图层系统：画笔、填色、吸管、橡皮、图层混合。', '可以导入图片、锁定透明、对称绘制，改动只影响选中部位。']),
        ('photo', '猫照', ['上传一张猫照片，浏览器本地 AI 自动识别品种、毛色、花纹与瞳色。', '识别完成后点「应用到预览」生成皮肤，可切 top-3 品种、点色板换主色继续微调，点「清除」一键撤回；照片不出本机。']),
        ('accessories', '饰品', ['头顶、脸部、颈部、尾尖四个挂点，点卡片即可试戴。', '选中后拖动手柄旋转、缩放、微调；也能上传白底 PNG 自制饰品。做好后点自制卡片上的「投稿」，单独上架饰品广场。']),
        ('gallery', '皮肤广场', ['社区作品和内置预设都在这里，支持搜索、标签筛选和排序。', '点「换上」直接应用，点「下载」保存 .kspet，投稿入口也在这一页。']),
        ('keyboards', '键盘广场与自捏键鼠', ['广场里挑一套键帽与鼠标配色，猫会在键盘后面一起展示；支持搜索、筛选、按已换上排序，还能试玩 9 个敲键盘动作。', '点顶部「自捏键鼠」进入编辑器：底壳/定位板/键帽/强调键/鼠标外壳与滚轮逐色调，键帽字色可切深色；鼠标有 8 种造型（经典/礼物盒/红包/篮球/复古球/饭团/磁带/南瓜）。', '键盘还能点亮：灯光效果可选敲击亮起、彩虹打字机、极光涟漪、暖光彩灯串、赛博霓虹、漂浮气泡/花瓣，主色与亮度可调，敲键瞬间键帽发光。', '桌垫有 10 种程序化纹样或「无桌垫」，可单独调底色；还能勾「分体键盘」+ 螺旋线、加「腕托」，并上传自己的 PNG/JPG/WEBP 铺满桌垫背景（点「清除图案」还原）。', '贴一张透明底 PNG 做成亚克力立牌，自动去白底、5 款画框、摆在键盘左右角。取个名字点「保存并换上」即可进本机图库；想上架就点「投稿这套」，单独上架键盘广场。']),
        ('preset', '模板', ['内置角色和社区作品是捏猫的起点，点卡片即载入外观。', '载入后继续调毛色、花纹和饰品，做出属于自己的版本。']),
        ('pack', '投稿（宠物 / 配饰 / 键鼠）', ['三类作品各自独立投稿、独立审核、独立上架，不会打包混在一起。', '宠物：进「投稿包」填简介下载 .zip（.kspet + 卡片信息 + 预览图），点「投稿到广场」提交，通过后进皮肤广场。', '配饰 / 键鼠：分别点「投稿」与「投稿这套」，提交后各自进饰品广场 / 键盘广场。']),
        ('keyboards', '保存上桌与键鼠同步', ['点顶栏「保存」导出 .kspet，把文件拖到桌面宠物身上，宠物、部位贴图和键鼠配色会一起换上，不需要手动导入 JSON。', '删除宠物时，随它带入的自定义键鼠主题会在没有其他猫引用时一并清理，设置回到经典配色。']),
        ('paint', '3D 与部位上色', ['2D / 3D 一键切换；3D 里可拖动旋转，耳朵、尾巴等显式部位色不会被重点色覆盖。', '左右眼可独立配色，画板与拆件的贴图会一起带到桌面预览。']),
        ('gallery', '复制 JSON / MCP', ['顶栏「复制 JSON」把当前宠物配置交给 AI 客户端继续微调；「复制 MCP」直接带上提示词。', '保存 .kspet 可导回本机；工坊侧栏还提供桌面 / 投稿 / 捏猫 / 饰品 / 键鼠指南。']),
    ],
    'workflow': [
        ('preset', '① 选底子并捏猫', ['进「模板」挑一只喜欢的角色作底子，再到毛色、花纹、脸型、眼睛、尾巴逐项调整。', '想要更贴合的身材，去「骨架」拖手柄；想画独特花纹，去「拆件」或「画板」。']),
        ('accessories', '② 捏饰品、配键鼠', ['在「饰品」试戴已有挂件，或上传白底 PNG 自制；选中后拖动调位置和角度。', '到「键盘广场」挑一套键帽配色，或点「自捏键鼠」自定义造型、桌垫纹样与上传图片，猫会在键盘后一起展示。']),
        ('explode', '③ 精修与检查', ['用「拆件」把猫拆成 12 块，逐块叠色或进画板精修。', '在「骨架」的三视图里转头检查接缝，确认各处花纹对齐。']),
        ('pack', '④ 宠物投稿', ['进「投稿包」填简介，点「下载投稿包」拿到 zip。', '点「投稿到广场」打开预填的 GitHub Issue 表单，把 zip 拖进附件提交（需 GitHub 登录）；通过后进皮肤广场。']),
        ('accessories', '⑤ 配饰独立投稿', ['在「饰品 → 自制饰品」里点这件饰品的「投稿」，下载配饰 zip 并打开配饰表单。', '管理员单独审核，通过后只进饰品广场，不会混进宠物投稿。']),
        ('keyboards', '⑥ 键鼠独立投稿', ['在「自捏键鼠」编辑器点「投稿这套」，下载键鼠 zip 并打开键鼠表单。', '单独审核，通过后只进键盘广场，也不会混进宠物投稿。']),
        ('gallery', '⑦ 追踪审核', ['在「我的投稿」点顶部「贴回投稿 Issue 链接」（或卡片上的同名按钮），粘贴各自的 Issue 链接，即可分别看到待审核 / 已通过 / 已上架。', '管理员在 GitHub 审核，通过后作品自动归档到对应广场，点「换上」就能被大家使用。']),
        ('keyboards', '⑧ 上桌与分享', ['想马上自用：点顶栏「保存」导出 .kspet，把文件拖到桌面宠物身上，宠物、部位贴图与键鼠配色一起换上。', '想交给 AI 继续改：复制 JSON 或 MCP 提示词；想备份：保存 .kspet，下次用「导入」原样带回。']),
    ],
    'foot': 'KeyShiba 宠物工坊 · 开源免费 · 内容以实际界面为准',
}

EN = {
    'cover_title': 'KeyShiba Pet Studio',
    'cover_sub': 'Illustrated User Manual',
    'cover_tag': 'A complete guide from crafting a cat to publishing it',
    'cover_meta': 'v1.1  ·  2026-12  ·  open-source desktop typing companion',
    'toc_title': 'Contents',
    'intro_title': 'Introduction',
    'intro_paras': [
        'KeyShiba is an open-source, transparent desktop typing pet. It keeps you company while you type — blinking, reacting and tapping on a keyboard — and can be reshaped into whatever you like.',
        'Open Pet Studio from the desktop menu — the web studio opens in your browser; nothing is uploaded. Craft a cat from scratch, fine-tune its parts, make accessories from white-background PNGs, pick a keyboard theme or craft your own keyboard and mouse, then click Save to export a .kspet and drop it onto the desktop pet to use it.',
        'Saved .kspet files can be imported again, and Copy JSON / Copy MCP let an AI client keep editing. Deleting a pet clears the custom keyboard/mouse theme it brought once no other pet uses it. Community submissions are reviewed and published separately for pets, accessories and keyboards.',
        'This manual walks through every feature with screenshots, then closes with one complete example: craft a cat → make accessories / tune your keyboard → refine → save a .kspet to apply it or publish → track review.',
    ],
    'feature_title': 'Features',
    'workflow_title': 'Walkthrough: from cat to plaza',
    'features': [
        ('fur', 'Fur', ['Base, second coat, chest, outline, plus ears, face, limbs and paws.', 'Every color is editable on its own and updates the live preview instantly.']),
        ('pattern', 'Pattern', ['Switch between solid, bicolor, tabby, calico, pointed and more.', 'Fine-tune patch layout, mask, forehead, flanks, stripes and tail pattern.']),
        ('shape', 'Shape', ['Round, square or fox-like outlines with ear type, spacing, posture and build.', 'Drag the sliders to see face and body proportions change.']),
        ('eyes', 'Eyes', ['Top/bottom iris, pupil shape, size and spacing are all adjustable.', 'Round, slit or star pupils, plus catchlight and squint effects.']),
        ('tail', 'Tail', ['Combine tail shape, color, tip color and length freely.', 'Straight, curl, plume and stub styles are one click away.']),
        ('rig', 'Rig', ['Drag the orange handles on the cat to tweak head width, ear spacing, leg length and more.', 'The three views reveal seams when the head turns; reset the body in one click.']),
        ('explode', 'Parts', ['Split the cat into 12 pieces and edit only the one you click.', 'Tint, clear and mirror, or open Paint for detailed work.']),
        ('paint', 'Paint', ['Full transparent layers: brush, fill, eyedropper, eraser and blending.', 'Import images, lock alpha and draw symmetrically — changes stay on the selected part.']),
        ('photo', 'Photo', ['Upload a cat photo and the in-browser AI detects breed, colors, pattern and eye color locally.', 'Click "Apply to preview" to create the skin — switch the top-3 breeds or pick palette colors to refine, "Clear" to undo; photos never leave the machine.']),
        ('accessories', 'Accessories', ['Four anchors — head top, face, neck, tail tip — click a card to try one on.', 'Drag handles to rotate, scale and nudge; upload a white-background PNG to make your own. Hit “Submit” on your own card to list it in the Accessories Plaza.']),
        ('gallery', 'Skin Plaza', ['Community works and built-in presets live here, with search, tag filters and sorting.', 'Apply with one click, download a .kspet, or start a submission from this page.']),
        ('keyboards', 'Keyboard Plaza & Desk Craft', ['Pick a keycap and mouse color set in the plaza — the cat shows up behind the keyboard too. Search, filter, sort by in-use, and try 9 typing actions.', 'Hit “Desk craft” to open the editor: tune case / plate / keycaps / accents / mouse shell and wheel colors, and switch keycap legends to dark; the mouse has 8 shapes (classic / gift box / red packet / basketball / retro ball / rice ball / cassette / pumpkin).', 'Light it up: choose press glow, rainbow typewriter, aurora ripple, warm LED string, cyber neon or floating bubbles / petals, with tunable color and intensity — keys light up as the cat types.', 'Pick from 10 procedural desk-mat motifs or “no mat”, set its base color, tick “split keyboard” with a coiled cable and add a wrist rest, and upload your own PNG/JPG/WEBP to fill the mat background (“clear image” to reset).', 'Drop a transparent PNG to make an acrylic standee — auto white-background cutout, 5 frame styles, placed at either corner of the board. Name it and hit “Save & apply” to add it to your local library; hit “Submit this set” to list it in the Keyboard Plaza.']),
        ('preset', 'Templates', ['Built-in characters and community works are your starting point — click to load a look.', 'Then keep tuning fur, pattern and accessories to make it your own.']),
        ('pack', 'Submissions (pet / accessory / keyboard)', ['Pets, accessories and keyboards are submitted, reviewed and listed separately — never packed together.', 'Pet: open Submission Pack, add an intro and download the zip, then “Submit to plaza” — approved pets land in the Skin Plaza.', 'Accessory / keyboard: hit “Submit” / “Submit this set” — approved items land in the Accessories / Keyboard Plaza.']),
        ('keyboards', 'Save a .kspet & sync', ['Click Save in the top bar to export a .kspet, then drop the file onto the desktop pet — the cat, part textures and keyboard/mouse colors apply together, no manual JSON import needed.', 'Deleting a pet clears the custom keyboard/mouse theme it brought once no other pet uses it, and settings return to Classic.']),
        ('paint', '3D & part colors', ['Switch between 2D and 3D in one click; in 3D you can orbit, and explicit part colors such as ears and tail stay visible over point-color shading.', 'Each eye can have its own color, and Paint / Parts textures travel with the cat to the desktop.']),
        ('gallery', 'Copy JSON / MCP', ['Copy JSON in the top bar hands the current cat to an AI client for further tuning; Copy MCP includes the prompt.', 'Save a .kspet to import it later. The studio sidebar also has guides for desktop use, publishing, cats, accessories and keyboards.']),
    ],
    'workflow': [
        ('preset', '1 · Pick a base & craft', ['Start from a template, then adjust fur, pattern, shape, eyes and tail step by step.', 'Use Rig for a better silhouette, or Parts / Paint for a unique pattern.']),
        ('accessories', '2 · Accessories & desk setup', ['Try on accessories or upload a white-background PNG; drag to place and rotate it.', 'Pick a keycap theme in Keyboard Plaza, or hit “Desk craft” to customize shapes, mat motifs and your own image — the cat appears behind the keyboard.']),
        ('explode', '3 · Refine & check', ['Split the cat into 12 parts in Parts, tint or clear each, or fine-tune in Paint.', 'Turn the head in Rig\'s three views to check that patterns line up.']),
        ('pack', '4 · Pet submission', ['Open Submission Pack, add an intro and download the zip.', 'Click “Submit to plaza”, drop the zip into the prefilled GitHub Issue form and submit (GitHub sign-in required); approved pets land in the Skin Plaza.']),
        ('accessories', '5 · Accessory submission', ['In Accessories → My accessories, hit “Submit” on your own item to download the accessory zip and open its form.', 'Admins review it separately; approved accessories land only in the Accessories Plaza.']),
        ('keyboards', '6 · Keyboard submission', ['In the Desk Craft editor, hit “Submit this set” to download the keyboard zip and open its form.', 'Reviewed separately; approved sets land only in the Keyboard Plaza.']),
        ('gallery', '7 · Track review', ['In “My submissions”, click “Paste your Issue link” at the top (or on a card) and paste each link to see pending / approved / published separately.', 'Approved works are archived to their own plaza automatically — apply with one click.']),
        ('keyboards', '8 · Apply & share', ['For local use, click Save in the top bar to export a .kspet and drop the file onto the desktop pet: the cat, part textures and keyboard/mouse colors apply together.', 'To keep editing with AI, copy JSON or the MCP prompt; to back it up, save a .kspet and import it again later.']),
    ],
    'foot': 'KeyShiba Pet Studio · open source & free · screenshots reflect the current UI',
}

# ---------- 绘制工具 ----------
def _latin_dominant(text):
    """英文段落按词断行，中文段落按字断行。"""
    latin = sum(1 for c in text if c.isascii() and c.isalpha())
    cjk = sum(1 for c in text if '\u4e00' <= c <= '\u9fff')
    return latin > cjk


def wrap(text, draw, fnt, max_w):
    def tw(s):
        return draw.textlength(s, font=fnt)

    if not _latin_dominant(text):
        out, cur = [], ''
        for ch in text:
            trial = cur + ch
            if tw(trial) <= max_w or not cur:
                cur = trial
            else:
                out.append(cur)
                cur = ch
        if cur:
            out.append(cur)
        return out

    # 英文：优先在空格断行；单个超长单词再逐字断。
    out, cur = [], ''
    for i, word in enumerate(text.split(' ')):
        piece = word if i == 0 else ' ' + word
        if tw(cur + piece) <= max_w:
            cur += piece
            continue
        if cur:
            out.append(cur)
            cur = ''
        if tw(word) <= max_w:
            cur = word
        else:
            for ch in word:
                if tw(cur + ch) <= max_w or not cur:
                    cur += ch
                else:
                    out.append(cur)
                    cur = ch
    if cur:
        out.append(cur)
    return out

def draw_lines(draw, lines, x, y, fnt, fill, lh, max_lines=None):
    if max_lines:
        lines = lines[:max_lines]
    for ln in lines:
        draw.text((x, y), ln, font=fnt, fill=fill)
        y += lh
    return y

def image_fit(path, max_w, max_h):
    im = Image.open(path).convert('RGB')
    ratio = min(max_w / im.width, max_h / im.height)
    return im.resize((round(im.width * ratio), round(im.height * ratio)), Image.LANCZOS)

def new_page(bg=(255, 255, 255)):
    return Image.new('RGB', (PAGE_W, PAGE_H), bg)

def header(draw, title, subtitle, page_no):
    draw.rectangle((0, 0, PAGE_W, 132), fill=BAND)
    draw.rectangle((0, 132, PAGE_W, 136), fill=ACCENT)
    draw.text((MARGIN, 40), title, font=HEI(46), fill=INK)
    if subtitle:
        draw.text((MARGIN, 94), subtitle, font=MSYH(24), fill=SUB)
    draw.text((PAGE_W - MARGIN - 90, 52), str(page_no), font=MSYH(26), fill=SUB)

def footer(draw, text):
    draw.line((MARGIN, PAGE_H - 56, PAGE_W - MARGIN, PAGE_H - 56), fill=LINE, width=2)
    draw.text((MARGIN, PAGE_H - 46), text, font=MSYH(18), fill=SUB)

def shot_page(t, title, paras, shot, page_no):
    im = new_page()
    d = ImageDraw.Draw(im)
    header(d, title, t['cover_tag'], page_no)
    y = 168
    for p in paras:
        lines = wrap(p, d, MSYH(26), PAGE_W - 2 * MARGIN)
        y = draw_lines(d, lines, MARGIN, y, MSYH(26), INK, 40) + 14
    pic = image_fit(os.path.join(SHOTS, shot + '.png'), PAGE_W - 2 * MARGIN, 720)
    px = (PAGE_W - pic.width) // 2
    py = min(y + 10, PAGE_H - 56 - pic.height - 20)
    im.paste(pic, (px, py))
    d = ImageDraw.Draw(im)
    d.rectangle((px - 2, py - 2, px + pic.width + 2, py + pic.height + 2), outline=LINE, width=2)
    footer(d, t['foot'])
    return im

def build(t, out_path):
    pages = []
    # 封面
    cover = new_page((252, 248, 241))
    d = ImageDraw.Draw(cover)
    d.rectangle((0, 0, PAGE_W, 22), fill=ACCENT)
    d.text((MARGIN, 210), t['cover_title'], font=HEI(84), fill=INK)
    d.text((MARGIN, 330), t['cover_sub'], font=HEI(60), fill=ACCENT)
    d.text((MARGIN, 430), t['cover_tag'], font=MSYH(32), fill=SUB)
    d.line((MARGIN, 520, PAGE_W - MARGIN, 520), fill=ACCENT, width=4)
    d.text((MARGIN, 580), t['cover_meta'], font=MSYH(26), fill=SUB)
    d.text((MARGIN, 720), t['toc_title'], font=HEI(40), fill=INK)
    toc = ([t['intro_title'], t['feature_title']] +
           [name for _, name, _ in t['features']] +
           [t['workflow_title']])
    y = 790
    for i, name in enumerate(toc, 1):
        d.text((MARGIN, y), f'{i:02d}   {name}', font=MSYH(26), fill=INK)
        y += 44
    footer(d, t['foot'])
    pages.append(cover)
    # 产品介绍
    intro = new_page()
    d = ImageDraw.Draw(intro)
    header(d, t['intro_title'], t['cover_tag'], 2)
    y = 176
    for p in t['intro_paras']:
        for ln in wrap(p, d, MSYH(28), PAGE_W - 2 * MARGIN):
            d.text((MARGIN, y), ln, font=MSYH(28), fill=INK)
            y += 44
        y += 20
    pic = image_fit(os.path.join(SHOTS, 'gallery.png'), PAGE_W - 2 * MARGIN, 620)
    intro.paste(pic, ((PAGE_W - pic.width) // 2, min(y + 16, PAGE_H - 90 - pic.height)))
    footer(d, t['foot'])
    pages.append(intro)
    # 功能页
    n = 3
    for shot, name, paras in t['features']:
        pages.append(shot_page(t, name, paras, shot, n))
        n += 1
    # 完整链路
    cover_wf = new_page((252, 248, 241))
    d = ImageDraw.Draw(cover_wf)
    d.rectangle((0, 0, PAGE_W, 22), fill=ACCENT)
    d.text((MARGIN, 300), t['workflow_title'], font=HEI(64), fill=INK)
    d.text((MARGIN, 420), t['cover_tag'], font=MSYH(30), fill=SUB)
    footer(d, t['foot'])
    pages.append(cover_wf)
    n += 1
    for shot, name, paras in t['workflow']:
        pages.append(shot_page(t, name, paras, shot, n))
        n += 1
    # 输出 PDF
    pages[0].save(out_path, 'PDF', save_all=True, append_images=pages[1:], resolution=150.0)
    print(f'  wrote {os.path.basename(out_path)}: {len(pages)} pages, {os.path.getsize(out_path)} bytes')

if __name__ == '__main__':
    print('Generating manuals...')
    build(ZH, os.path.join(OUT, 'keyshiba-workshop-zh.pdf'))
    build(EN, os.path.join(OUT, 'keyshiba-workshop-en.pdf'))
    print('Done.')
