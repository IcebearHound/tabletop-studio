"""Package fixed, data-backed exhibit assets without touching model results."""
from base64 import b64encode
from collections import Counter
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
G = Path(os.environ.get('EXHIBIT_RESULTS_DIR',
         HERE.parent/'tabletop_ml/verification/hilo02_photo_conditioned/generalization-v1'))
OUT = HERE/'assets'
OUT.mkdir(exist_ok=True)


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def crop(root, target, image, box):
    with Image.open(root/image) as source:
        source.crop(box).convert('RGB').save(OUT/(target+'.webp'), quality=91, method=6)


def poster(root, target, filename):
    with Image.open(root/filename) as im:
        a = np.asarray(im.convert('RGB'))
    flat = a.reshape(-1,3)
    dark = flat[flat.max(axis=1)<100]
    rgb = np.asarray(Counter(map(tuple,dark)).most_common(1)[0][0],dtype=int)
    background = abs(a.astype(int)-rgb).max(axis=2)<=2
    y,x = np.where(background)
    y0,y1,x0,x1 = y.min()+4,y.max()-4,x.min()+4,x.max()-4
    a = a[y0:y1,x0:x1]
    pixels = np.dstack((a, np.where(background[y0:y1,x0:x1],0,255).astype('uint8')))
    result=Image.fromarray(pixels)
    result.crop(result.getbbox()).save(OUT/(target+'.webp'),quality=92,method=6)


def make(id, root, model, photo, photo_rect, render_rect, detail_img, detail_rect, preview, extra):
    raw = (root/model).read_bytes()
    if raw[:4]!=b'glTF':
        raise ValueError(f'{model} is not a GLB')
    script = 'window.exhibitReceive('+json.dumps(id)+',"' + b64encode(raw).decode('ascii') + '");\n'
    (OUT/f'{id}-model.js').write_text(script,encoding='utf-8')
    crop(root,id+'-photo',photo,photo_rect)
    crop(root,id+'-render',photo,render_rect)
    crop(root,id+'-detail',detail_img,detail_rect)
    poster(root,id+'-poster',preview)
    surface,held = (read(root/name) for name in ('surface.json','held.json'))
    return {
      'f':[f"{surface['object_macro_surface_f_score_unmatched_as_zero']['10']*100:.2f}",'%'],
      'iou':[f"{held['object_union_iou']*100:.2f}",'%'],
      'count':[str(held['matches_at_iou_50']),'/'+str(held['real_visible_instances'])],
      'held':len(held['heldout_frames']),
      **extra,
    }


six = G/'hilo06-mug-lab-v1'
twenty_eight = G/'hilo28-native-profile-dev-v1/round-mug-stereo-dev-v1'
cavity = read(six/'final-cavity.json')['summary']['interior']['mae_mm']
slim = read(twenty_eight/'aperture-held.json')['mae_mm']
catalog = {
    'hilo06': make('hilo06',six,'finished/scene.glb','comparison.jpg',
        (10,435,400,786),(810,435,1200,786),'cup-detail.jpg',(845,49,1158,400),'interactive-preview.png',
        {'title':'HILO 06','detailTitle':'杯腔与杯把，不再糊成一团',
         'detailCopy':'多张原图约束杯口和把手的开孔；两套 RGB 深度预测排除过浅的内腔。',
         'detailLabel':'杯口 / 把手通孔','detailAlt':'新版杯子灰模，可见杯口、内壁和把手的开孔',
         'gainLabel':'可见内腔深度误差','gain':f'{cavity[0]:.2f} → {cavity[1]:.2f} mm',
         'compareLabel':'HILO 06 · 留出机位 46'}),
    'hilo28': make('hilo28',twenty_eight,'soft-interior/scene.glb','scene-comparison.jpg',
        (10,49,400,400),(810,49,1200,400),'final-mug-comparison.jpg',(829,435,1180,786),'interactive-final.png',
        {'title':'HILO 28','detailTitle':'薄杯壁，也有真实的内腔',
         'detailCopy':'从侧面和俯视照片恢复细长圆杯，保留连续的杯壁；同桌还包含控制器、细工具和六边形杯。',
         'detailLabel':'圆杯 / 开放内腔','detailAlt':'从俯视机位渲染的新版细长圆杯，可以看见内壁',
         'gainLabel':'可见内腔深度误差','gain':f'{slim[0]:.2f} → {slim[-1]:.2f} mm',
         'compareLabel':'HILO 28 · 留出机位 arc5_image10'}),
}
(OUT/'catalog.js').write_text('window.EXHIBIT = '+json.dumps(catalog,ensure_ascii=False)+';\n',encoding='utf-8')
print('Packaged two original GLBs, photo pairs and measured results.')
