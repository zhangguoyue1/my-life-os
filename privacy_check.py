# -*- coding: utf-8 -*-
"""部署前隐私红线扫描：命中真名 / 具体盈亏金额 / 私密细节即中止发布。
用法：python privacy_check.py [目录]，默认扫描当前脚本所在目录。
退出码 0 = 安全，1 = 发现敏感词（禁止部署）。
"""
import os, re, sys

BLOCK = [
    '张国越',          # 真名
    '戒色', '破戒',     # 私密拉锯
    '心理咨询',        # 私密咨询
    '3677', '3559', '3600', '1236',  # 具体盈亏金额（独特数字，避免误伤字数/年份）
]
# 允许的占位/说明词（不误伤）
WHITELIST = []

def main():
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
    hits = []
    for fn in sorted(os.listdir(root)):
        if not fn.endswith(('.js', '.json', '.html', '.md', '.css')):
            continue
        p = os.path.join(root, fn)
        try:
            txt = open(p, encoding='utf-8').read()
        except Exception:
            continue
        for w in BLOCK:
            n = txt.count(w)
            if n:
                hits.append((fn, w, n))
    if hits:
        print('❌ 隐私红线扫描未通过，禁止部署：')
        for fn, w, n in hits:
            print(f'   {fn}: "{w}" × {n}')
        sys.exit(1)
    print('✅ 隐私红线扫描通过：0 命中真名 / 具体盈亏 / 私密细节')
    checked = [f for f in os.listdir(root) if f.endswith(('.js', '.json', '.html', '.md', '.css'))]
    print(f'   已扫描 {len(checked)} 个文件：{", ".join(checked)}')

if __name__ == '__main__':
    main()
