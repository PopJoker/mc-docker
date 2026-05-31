# 模擬按下一個不影響操作的鍵（如 Scroll Lock），每 60 秒一次
$w = New-Object -ComObject WScript.Shell
while($true) {
  $w.SendKeys('{SCROLLLOCK}')
  Start-Sleep -Seconds 60
}