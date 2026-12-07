import sys,json
from playwright.sync_api import sync_playwright
ft,view=sys.argv[1],sys.argv[2]
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    g=b.new_page(viewport={"width":1280,"height":720})
    g.goto(f"http://127.0.0.1:5180/?bench={ft}&view={view}"); g.wait_for_selector("#startup.is-hidden",state="attached",timeout=170000)
    g.wait_for_function("window.__bench && window.__bench.simSeconds>1",timeout=170000)
    for i,t in enumerate([5,15,28]):
        g.wait_for_function(f"window.__bench.simSeconds>{t}",timeout=600000)
        g.screenshot(path=f"/tmp/shots/base_{ft}_{view}_{i}.png",timeout=120000)
    g.wait_for_function("window.__bench.done",timeout=600000)
    r=g.evaluate("(()=>{const f=[...__bench.frames].sort((a,b)=>a-b);const q=x=>f[Math.floor(x*(f.length-1))];return {frames:f.length,loadMs:__bench.loadMs,p50:q(.5),p99:q(.99),max:f[f.length-1],heapMb:__bench.heapMb.slice(-1)[0]}})()")
    print(json.dumps(r)); b.close()
