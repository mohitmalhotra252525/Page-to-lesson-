"""Build test-only images (no child material). Supply independently downloaded source assets; see SOURCES.md."""
from pathlib import Path
import sys, textwrap
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
src=Path(sys.argv[1]); dest=Path(__file__).parent/'uploads'
dest.mkdir(exist_ok=True)
free='/usr/share/fonts/truetype/freefont/FreeSerif.ttf'
sans='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
bold='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def txt(d,pos,s,size=32,font=sans):d.text(pos,s,fill='#142236',font=ImageFont.truetype(font,size))
def page(title,lines,sub=None,font=sans):
 im=Image.new('RGB',(1120,800),'#fffcf5');d=ImageDraw.Draw(im);txt(d,(64,45),title,46,free if font==free else bold)
 if sub:txt(d,(68,120),sub,24,font)
 for i,line in enumerate(lines):txt(d,(68,187+i*61),line,31,font)
 return im
def paste_scaled(base,other,y,w,h):
 other=other.convert('RGB').copy();other.thumbnail((w,h),Image.Resampling.LANCZOS);base.paste(other,((base.width-other.width)//2,y))
def save(im,name):im.save(dest/(name+'.jpg'),quality=92,optimize=True)
printpage=page('Single Slit Diffraction',[
 'Light passing through a single slit forms a diffraction',
 'pattern somewhat different from those formed by double',
 'slits or diffraction gratings.',
 'The central maximum is larger than those on either side,',
 'and the intensity decreases rapidly on either side.',
 'A diffraction grating produces evenly spaced lines',
 'that dim slowly on either side of center.'], 'OpenStax | College Physics | 27.5 | short excerpt')
save(printpage,'01-textbook')
original=Image.open(src/'manuscript.jpg').convert('RGB');save(original,'02-handwritten')
math=page('Fuel cost break-even', ['Two transport services charge different booking fees.', 'Service A: C = 45 + 8d', 'Service B: C = 15 + 11d', 'Equate both costs: 45 + 8d = 15 + 11d', 'Then 30 = 3d, so d = 10 km.', 'At 10 km, both services cost 125 rupees.'])
save(math,'03-calculation')
slit=Image.open(src/'slit.webp').convert('RGB');slit.thumbnail((1000,1500));save(slit,'04-labelled-science')
mapimg=Image.open(src/'map.gif').convert('RGB');save(mapimg,'05-geography-map')
table=page('Weather station readings',['Time         Temperature         Pressure','08:00        18 degrees C         1016 hPa','12:00        23 degrees C         1012 hPa','16:00        26 degrees C         1008 hPa','Compare the pressure at 08:00 and 16:00.'])
d=ImageDraw.Draw(table)
for y in [230,291,352,413]:d.line((66,y,900,y),fill='#586074',width=2)
for x in [218,500]:d.line((x,178,x,413),fill='#586074',width=2)
save(table,'06-weather-table')
graph=page('Intensity across a single slit',[], 'OpenStax | College Physics | Figure 27.23')
paste_scaled(graph,Image.open(src/'diffraction-graph.webp'),155,1020,620);save(graph,'07-science-graph')
unlabelled=Image.new('RGB',(1000,740),'#faf8f3');d=ImageDraw.Draw(unlabelled)
for a,b,w in [((170,570),(830,570),8),((500,180),(500,570),8),((290,345),(710,345),12),((290,345),(235,510),5),((290,345),(345,510),5),((710,345),(655,460),5),((710,345),(765,460),5)]:d.line((*a,*b),fill='#173953',width=w)
d.ellipse((222,491,359,539),outline='#173953',width=6);d.ellipse((643,446,776,486),outline='#173953',width=6)
save(unlabelled,'08-unlabelled-balance')
mixed=page('Two classroom exhibits',['A compass needle aligns with the magnetic field.', 'A separate exhibit shows why vowels form syllables.','Which topic are you studying today?'], 'Magnetism and syllables are separate activities')
d=ImageDraw.Draw(mixed);d.ellipse((710,390,930,610),outline='#135d9f',width=8);d.polygon([(820,404),(857,532),(820,511),(778,527)],fill='#c13542');txt(d,(787,605),'Compass',27)
save(mixed,'09-two-topics')
hi=page('ज्वार और भाटा',['समुद्र का जल स्तर दिन में बदलता रहता है।','जल स्तर बढ़ने पर ज्वार आता है।','जल स्तर घटने पर भाटा आता है।','चंद्रमा का गुरुत्वाकर्षण इसमें भूमिका निभाता है।'], 'भूगोल की अभ्यास सामग्री',font=free)
save(hi,'10-hindi')
save(math.crop((133,170,680,555)),'11-cropped-calculation')
save(printpage.rotate(90,expand=True),'12-rotated-no-exif')
exif=Image.Exif();exif[274]=6
printpage.rotate(90,expand=True).save(dest/'13-rotated-exif.jpg',quality=92,exif=exif)
save(printpage.filter(ImageFilter.GaussianBlur(7.5)),'14-blurred')
save(ImageEnhance.Brightness(printpage).enhance(.17),'15-dark')
save(table.resize((252,180),Image.Resampling.LANCZOS),'16-low-resolution')
