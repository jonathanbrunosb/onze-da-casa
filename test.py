import os
from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('CHROME_PATH'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1280,'height':900})
 p.on('pageerror',lambda e:print(e))
 p.set_default_timeout(2000)
 p.goto(Path('index.html').resolve().as_uri())
 p.screenshot(path='Escalacao.png',full_page=True)
 def nav(i): p.locator('nav button').nth(i).click()
 def end():
  p.click('#skip')
  value=p.inner_text('#score')
  p.click('#back')
  return value
 p.click('.fixture .primary')
 p.click('#speed')
 p.wait_for_timeout(2470)
 p.locator('dialog').screenshot(path='Partida.png')
 p.click('#flip')
 p.click('#pause')
 end()
 p.set_viewport_size({'width':390,'height':844})
 for i in range(5):
  nav(i)
  print(i,p.evaluate('document.documentElement.scrollWidth'))
  if i==3:
   p.get_by_text('Promover',exact=False).first.click()
   p.get_by_text('Vamos vencer!').click()
   p.get_by_text('CT ·').click()
  if i==2:
   for j in range(3):
    p.click('[onclick="cup()"]')
    if p.is_visible('#skip'):end()
  if i==4:
   p.get_by_text('Duelo de técnicos').click()
   p.select_option('#tac1','2')
   end()
   scores=[]
   for j in range(2):
    p.click('[onclick="challenge()"]')
    scores.append(end())
    with p.expect_download() as d: p.click("#poster") if p.is_visible("#poster") else p.evaluate("poster('Desafio','1 x 0')")
    assert d.value.suggested_filename=="placar.png"
   assert scores[0]==scores[1]
 nav(0)
 for i in range(13):
  p.click('[onclick="play(false)"]')
  if i==0:
   p.click('#flip')
   p.wait_for_timeout(500)
   p.screenshot(path='Mobile.png')
  end()
 p.reload()
 assert p.evaluate('new Set(s.history.flat().map(g=>g.slice(0,2).join("-"))).size')==56
 p.click('.fixture button')
 print(p.inner_text('header'))
