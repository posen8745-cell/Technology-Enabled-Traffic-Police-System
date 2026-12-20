# T 字路口科技交警：Python 簡化模型（修正版）
# AI 整理的基礎練習，不使用 import、def 或亂數。
# 方向編號：0 右方、1 左方、2 支線

green_limit = [50, 40, 50]    # 原定綠燈秒數
min_green = [50, 15, 12]      # 最短綠燈秒數
arrival = [10, 24, 14]        # 各方向到車間隔

for mode in ("fixed", "smart"):
    cars = [27, 13, 2]        # 初始排隊車輛
    wait = [0, 0, 0]         # 各方向總等待車輛秒數
    green = 0                # 右方先放行
    timer = 0                # 本次綠燈已過秒數
    alert_sec = 0            # 右方連續壅塞秒數
    empty_sec = 0            # 目前綠燈方向連續無車秒數

    for sec in range(600):
        # 1. 每秒加入各方向的新到車輛
        for i in range(3):
            if sec % arrival[i] == 0:
                cars[i] += 1

        # 2. 偶數秒時，綠燈方向最多放行一輛車
        if sec % 2 == 0 and cars[green] > 0:
            cars[green] -= 1

        # 3. 累計每秒放行後的剩餘車輛
        for i in range(3):
            wait[i] += cars[i]

        # 4. 判斷右方是否持續壅塞
        if cars[0] >= 5:
            alert_sec += 1
        else:
            alert_sec = 0

        # 5. 記錄目前綠燈方向是否已清空
        if cars[green] == 0:
            empty_sec += 1
        else:
            empty_sec = 0

        timer += 1

        # 6. 固定配時：達原定時間就換燈
        change = timer >= green_limit[green]

        # 智慧疏導：左方或支線沒有車時才能提早換燈
        if mode == "smart" and green != 0:
            if alert_sec >= 8 and timer >= min_green[green]:
                if empty_sec >= 2:
                    change = True

        # 7. 右方 → 左方 → 支線 → 右方
        if change:
            green = (green + 1) % 3
            timer = 0
            empty_sec = 0

    # 8. 輸出比較結果
    if mode == "fixed":
        print("固定配時")
    else:
        print("智慧疏導")

    print("總等待車輛秒數：", sum(wait))
    print("各方向等待車輛秒數：", wait)
    print("最後剩餘車輛：", cars)
    print()
