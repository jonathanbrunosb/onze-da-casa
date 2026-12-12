"""Run with CHROME_PATH and optionally ODC_MOBILE pointing to a private bundle."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as w:
    browser = w.chromium.launch(executable_path=os.getenv("CHROME_PATH"), args=["--no-sandbox"])
    for width in [320, 390, 1280]:
        p = browser.new_page(viewport={"width":width, "height":820})
        p.set_default_timeout(7000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("dialog", lambda d:d.accept())
        p.goto((Path(__file__).resolve().parents[1]/"index.html").as_uri())
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
        original = p.evaluate("localStorage.onzeCasa2")
        p.click("#brief")
        assert "Energia média" in p.inner_text("#hub")
        p.click("#focusLine")
        for attempt in (1,2):
            p.click("#daily")
            p.click("#startDaily")
            p.click("#skip")
            p.wait_for_selector("#back")
            assert f"Tentativa {attempt}" in p.inner_text("#modal")
            p.click("#back")
        assert original == p.evaluate("localStorage.onzeCasa2")
        p.reload()
        assert "Melhor" in p.inner_text("#daily")
        p.click("#atlas")
        p.set_input_files("#oneFile", {"name":"bad.json","mimeType":"application/json","buffer":b'{}'})
        p.wait_for_function("document.querySelector('#hubStatus').textContent.includes('Falha')")
        if width==390 and os.getenv("ODC_MOBILE"):
            p.set_input_files("#oneFile", os.environ["ODC_MOBILE"])
            p.wait_for_function("document.querySelector('#hubStatus').textContent.includes('verificada')")
            p.click("#catalogue")
            p.wait_for_selector("#wList")
            p.click("#wBrazil")
            assert p.locator(".wrow").count() >= 1
            assert p.input_value("#wSeason")==""
            p.click("#wReal")
            assert p.input_value("#wSit")=="real"
            assert p.locator(".wrow").count()
        else:
            p.click("#catalogue")
            p.wait_for_selector("#wDemo")
        url = p.url.split("?")[0]
        p.goto(url+"?desafio=0057")
        assert p.input_value("#seed") == "0057"
        p.goto(url+"?desafio=abc")
        assert p.locator("#seed").count()==0
        assert not errors, errors
        print(width, "ok")
        p.close()
    browser.close()
