# T 字路口科技交警：Python 簡化模型
# 由 AI 協助整理，作為理解號誌控制邏輯的練習。
# 不使用 import，也不使用亂數。

for mode in ("fixed", "smart"):
    # 每種模式都從相同初始狀態開始
    right_cars = 27
    left_cars = 13
    branch_cars = 2

    light = "RIGHT_GREEN"
    timer = 0
    alert_sec = 0
    total_wait_time = 0

    for sec in range(600):
        # 1. 固定間隔增加新到車輛
        if sec % 10 == 0:
            right_cars += 1
        if sec % 24 == 0:
            left_cars += 1
        if sec % 14 == 0:
            branch_cars += 1

        # 2. 每隔兩秒，綠燈方向最多放行一輛車
        if sec % 2 == 0:
            if light == "RIGHT_GREEN" and right_cars > 0:
                right_cars -= 1
            elif light == "LEFT_GREEN" and left_cars > 0:
                left_cars -= 1
            elif light == "BRANCH_GREEN" and branch_cars > 0:
                branch_cars -= 1

        # 3. 累計各方向剩餘車輛的等待車輛秒數
        total_wait_time += right_cars + left_cars + branch_cars

        # 4. 記錄右方連續壅塞的秒數
        if right_cars >= 5:
            alert_sec += 1
        else:
            alert_sec = 0

        # 5. 判斷是否切換號誌
        timer += 1

        if light == "RIGHT_GREEN" and timer >= 50:
            light = "LEFT_GREEN"
            timer = 0

        elif light == "LEFT_GREEN" and timer >= 40:
            light = "BRANCH_GREEN"
            timer = 0

        elif light == "BRANCH_GREEN":
            if mode == "smart" and alert_sec >= 8 and timer >= 10:
                light = "RIGHT_GREEN"
                timer = 0
            elif timer >= 50:
                light = "RIGHT_GREEN"
                timer = 0

    # 6. 輸出模擬結果
    if mode == "fixed":
        print("固定配時")
    else:
        print("智慧疏導")

    print("總等待車輛秒數：", total_wait_time)
    print("最後剩餘車輛：", right_cars, left_cars, branch_cars)
    print()
