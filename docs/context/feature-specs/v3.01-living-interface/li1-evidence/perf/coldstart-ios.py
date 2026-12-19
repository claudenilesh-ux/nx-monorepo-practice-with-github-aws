# Cold start to first interactive screen: terminate Expo Go, open the build's Metro URL, poll screenshots until the
# project list (three rows, fetched from the API and tappable) matches that build's loaded reference.
# usage: python3 -I coldstart2.py runs name=port=ref.png ...   (interleaved)
import subprocess, sys, time, os
from PIL import Image
DEV = 'D2B8D22A-0AC3-49A9-A59C-5A7D325464D6'; SHOT = '/private/tmp/claude-501/s/360459719878/scratchpad/cs2.png'
BOX = (40, 520, 1160, 1210)  # the three project rows, device pixels
runs = int(sys.argv[1]); builds = [a.split('=') for a in sys.argv[2:]]
refs = {n: Image.open(r).convert('L').crop(BOX) for n, _, r in builds}
W, H = BOX[2] - BOX[0], BOX[3] - BOX[1]
def diff(name):
    subprocess.run(['xcrun', 'simctl', 'io', DEV, 'screenshot', '--type=png', SHOT], capture_output=True)
    im = Image.open(SHOT).convert('L').crop(BOX)
    return sum(abs(a - b) for a, b in zip(im.getdata(), refs[name].getdata())) / (W * H)
res = {n: [] for n, *_ in builds}
for r in range(runs):
    for name, port, _ in builds:
        subprocess.run(['xcrun', 'simctl', 'terminate', DEV, 'host.exp.Exponent'], capture_output=True); time.sleep(5)
        load = os.getloadavg()[0]; t0 = time.monotonic()
        subprocess.run(['xcrun', 'simctl', 'openurl', DEV, f'exp://localhost:{port}'], capture_output=True)
        polls, t = 0, None
        while time.monotonic() - t0 < 90:
            d = diff(name); polls += 1
            if d < 4: t = time.monotonic() - t0; break
        res[name].append(t)
        print(f'{name} run {r+1}: {t and round(t*1000)} ms ({polls} polls, load at start {load:.1f})', flush=True)
for n, v in res.items():
    ok = sorted(x for x in v if x); print(n, 'median', round(ok[len(ok)//2]*1000) if ok else None, 'ms; all', [round(x*1000) if x else None for x in v])
