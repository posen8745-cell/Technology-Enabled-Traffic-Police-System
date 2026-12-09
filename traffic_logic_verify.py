import random
def run_simulation(mode):
  random.seed(8745)
  right_cars = 27
  left_cars = 13
  branch_cars = 2
  light = "RIGHT_GREEN"
  timer = 0
  alert_sec = 0
  total_wait_time = 0
  for sec in range(600):
    if sec % 10 == 0 and random.random() < 0.8:
      right_cars += 1
    if sec % 24 == 0 and random.random() < 0.8:
      left_cars += 1
    if sec % 14 == 0 and random.random() < 0.8:
      branch_cars += 1
    if light == "RIGHT_GREEN" and sec % 2 == 0 and right_cars > 0:
      right_cars -= 1
    elif light == "LEFT_GREEN" and sec % 2 == 0 and left_cars > 0:
      left_cars -= 1
    elif light == "BRANCH_GREEN" and sec % 2 == 0 and branch_cars > 0:
      branch_cars -= 1
    total_wait_time += right_cars + left_cars + branch_cars
    if right_cars >= 5:
      alert_sec += 1
    else:
      alert_sec = 0
    timer += 1
    if light == "RIGHT_GREEN" and timer >= 50:
      light, timer = "LEFT_GREEN", 0
    elif light == "LEFT_GREEN" and timer >= 40:
      light, timer = "BRANCH_GREEN", 0
    elif light == "BRANCH_GREEN":
      if mode == "smart" and alert_sec >= 8 and timer >= 10:
        light, timer = "RIGHT_GREEN", 0
      elif timer >= 50:
        light, timer = "RIGHT_GREEN", 0
  return total_wait_time, right_cars, left_cars, branch_cars
fixed_res = run_simulation("fixed")
smart_res = run_simulation("smart")
print(f"固定秒數 -> 總停等秒數: {fixed_res[0]} 秒, 最後剩餘車輛: {fixed_res[1:]}")
print(f"智慧疏導 -> 總停等秒數: {smart_res[0]} 秒, 最後剩餘車輛: {smart_res[1:]}")
