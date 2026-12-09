import sys, glob
from PIL import Image
name = sys.argv[1]
d = '/mnt/d/_mk/blockhex/shots/steps_' + name
files = sorted(glob.glob(d + '/step_*.png'))
frames = []
for f in files:
    im = Image.open(f).convert('RGB').crop((318, 37, 1250, 900))   # the 3D view with the playback bar
    frames.append(im.resize((im.width * 3 // 4, im.height * 3 // 4), Image.LANCZOS).convert('P', palette=Image.ADAPTIVE, colors=128))
out = '/mnt/d/_mk/blockhex/shots/' + name + '_steps.gif'
dur = [1400] * len(frames)
dur[-1] = 4000
frames[0].save(out, save_all=True, append_images=frames[1:], duration=dur, loop=0, optimize=True)
print(out, len(frames), 'frames', frames[0].size)
