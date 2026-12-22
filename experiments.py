"""Numerical experiment models and instrument measurements for Lexpo.

Each model declares its own adjustable quantities, units, output curves and
limitations. All values are calculated on demand, including the guide presets.
"""

import math
from pathlib import Path
import json

import numpy as np

ROOT = Path(__file__).resolve().parent
GUIDE = json.loads((ROOT / 'web' / 'guide.json').read_text(encoding='utf-8'))
MODELS = {}
EXTRA = []
TAU = 2 * np.pi
H = 6.62607015e-34
C = 299792458.0


def p(key, label, default, minimum, maximum, unit='', step='any'):
    return dict(key=key, label=label, default=default, min=minimum, max=maximum, unit=unit, step=step)


def register(ids, params, x, y, model, note):
    def wrap(func):
        for identifier in ids.split():
            MODELS[identifier] = dict(params=params, x=x, y=y, model=model, note=note, fn=func)
        return func
    return wrap


def additional(identifier, name, equipment, description, principle):
    EXTRA.append(dict(id=identifier, tier=5, name=name, equipment=equipment, description=description, principle=principle))


def curve(name, x, y, color=None):
    x, y = np.asarray(x), np.asarray(y)
    points = [[float(a), float(b) if np.isfinite(b) else None] for a,b in zip(x,y)]
    return dict(name=name, points=points, **({'color':color} if color else {}))


def metric(label, value, unit=''):
    return dict(label=label, value=float(value) if np.isfinite(value) else None, unit=unit)


def result(series, *metrics, image=None, details=None):
    out = dict(series=series, metrics=list(metrics))
    if image is not None:
        a = np.nan_to_num(image, nan=0, posinf=1, neginf=0)
        if a.ndim == 2: a = np.repeat(a[:,:,None],3,axis=2)
        out['image'] = dict(width=a.shape[1], height=a.shape[0], pixels=np.rint(np.clip(a,0,1)*255).astype(np.uint8).ravel().tolist())
    if details: out['details'] = details
    return out


def lin(a,b,n=401): return np.linspace(a,b,n)
def rgb(w):
    w=np.asarray(w)
    return np.stack((np.clip((w-505)/75,0,1)+np.clip((440-w)/60,0,1), np.clip((w-440)/65,0,1)*np.clip((650-w)/65,0,1), np.clip((510-w)/65,0,1)),axis=-1).clip(0,1)


def spectral_image(intensity, wavelength):
    c=rgb(wavelength)
    return np.tile((np.clip(intensity,0,1)[:,None]*c)[None,:,:],(65,1,1))


def stripe(y, wavelength):
    return np.repeat((np.clip(y,0,1)[:,None]*rgb(wavelength)) [None,:,:],70,axis=0)


wave=p('wavelength','Wavelength',532,380,780,'nm',1)
index=p('index','Refractive index',1.5,1,3,'',.001)
angle=p('angle','Angle',45,0,89.9,'°',1)
power=p('power','Relative input power',1,0,1,'',.01)


@register('1-1',[p('diameter','Pinhole diameter',.5,.02,5,'mm'),p('length','Camera length',150,10,1000,'mm'),p('distance','Object distance',1000,50,10000,'mm'),wave], 'Pinhole diameter (mm)','Blur diameter (mm)','Geometric blur + diffraction', 'Incoherent approximation; image uses an ideal test target blurred by the calculated spot.')
def pinhole(v):
    d,L,u,w=v['diameter'],v['length'],v['distance'],v['wavelength']*1e-6
    x=lin(.02,5); geo=x*(1+L/u); dif=2.44*w*L/x; blur=np.hypot(geo,dif); spot=math.hypot(d*(1+L/u),2.44*w*L/d)
    grid=np.linspace(-1,1,120);X,Y=np.meshgrid(grid,grid); img=(((abs(X)<.18)&(Y<.55)&(Y>-.45))|((Y>.32)&(Y<.73)&(abs(X)<.75*(.75-Y)+.1))).astype(float)
    # A Gaussian point-spread function provides a view of the inversion and blur.
    fx=np.fft.fftfreq(120); F,G=np.meshgrid(fx,fx); sigma=max(.3,spot/(max(L/u*100,1))*35); img=np.fft.ifft2(np.fft.fft2(img)*np.exp(-2*np.pi**2*sigma**2*(F**2+G**2))).real
    return result([curve('Combined blur',x,blur),curve('Geometric',x,geo),curve('Diffraction',x,dif)],metric('Image magnification',-L/u,'×'),metric('Blur diameter',spot,'mm'),metric('Best aperture',x[np.argmin(blur)],'mm'),image=img)


@register('1-2',[angle], 'Incident angle (°)','Reflected angle (°)','Specular reflection','Ideal plane mirror, angles measured from the normal.')
def reflection(v):
    x=lin(0,90);return result([curve('Reflection',x,x)],metric('Incident',v['angle'],'°'),metric('Reflection',v['angle'],'°'),metric('Deflection',180-2*v['angle'],'°'))


@register('1-3',[angle,p('n1','Incident index',1,1,3,'',.001),p('n2','Transmitted index',1.5,1,3,'',.001)],'Incident angle (°)','Refracted angle (°)', 'Snell’s law','Angles beyond the critical angle have total internal reflection and no transmitted ray.')
def refraction(v):
    x=lin(0,89.99);s=v['n1']/v['n2']*np.sin(np.deg2rad(x));y=np.rad2deg(np.arcsin(np.clip(s,-1,1)));y[s>1]=np.nan
    a=v['angle'];q=v['n1']/v['n2']*math.sin(math.radians(a));critical=math.degrees(math.asin(v['n2']/v['n1'])) if v['n1']>v['n2'] else 90
    return result([curve('Refraction',x,y),curve('Incident',x,x)],metric('Refracted angle',math.degrees(math.asin(q)) if q<=1 else np.nan,'°'),metric('Index ratio',v['n2']/v['n1']),metric('Critical angle',critical,'°'))


@register('1-4',[p('depth','Actual depth',100,1,1000,'mm'),p('index','Liquid index',1.333,1,2.5),angle],'Viewing angle in air (°)','Apparent depth (mm)','Apparent-depth geometry','Flat interface and a small ray bundle; excludes the vessel rim and lens of the eye.')
def apparent(v):
    a=lin(.001,89);t=np.arcsin(np.sin(np.deg2rad(a))/v['index']);y=v['depth']*np.tan(t)/np.tan(np.deg2rad(a));A=max(.001,v['angle']);d=v['depth']*math.tan(math.asin(math.sin(math.radians(A))/v['index']))/math.tan(math.radians(A))
    return result([curve('Apparent depth',a,y)],metric('Actual depth',v['depth'],'mm'),metric('Apparent depth',d,'mm'),metric('Displacement',v['depth']-d,'mm'))


@register('1-5 2-7',[p('core','Core index',1.49,1.001,3),p('clad','Outside index',1,1,2.9),p('length','Guide length',100,1,1000,'mm'),p('width','Guide width',6,.1,50,'mm'),p('angle','Ray angle to guide axis',20,0,89,'°')],'Ray angle from guide axis (°)','Guided fraction','Geometric TIR / step-index guide','Ideal straight slab guide; bend losses and guided electromagnetic modes require additional models.')
def tir(v):
    ratio=min(1,v['clad']/v['core']);critical=math.degrees(math.asin(ratio));accept=90-critical;x=lin(0,89.9);y=(x<=accept).astype(float);bounces=v['length']*math.tan(math.radians(v['angle']))/v['width']
    return result([curve('Trapped ray',x,y)],metric('Critical angle',critical,'°'),metric('Maximum guided angle',accept,'°'),metric('Reflection count',bounces if v['angle']<accept else 0))


@register('1-6',[index,p('dispersion','Cauchy coefficient',.025,0,.15),p('apex','Prism apex',60,1,80,'°'),p('distance','Screen distance',300,10,2000,'mm')],'Wavelength (nm)','Deviation (°)','Prism minimum deviation', 'Cauchy-type dispersion; each wavelength shown at its minimum-deviation geometry.')
def prism(v):
    w=lin(380,780); n=v['index']+v['dispersion']*((550/w)**2-1);A=math.radians(v['apex']);a=n*math.sin(A/2);dev=2*np.rad2deg(np.arcsin(np.clip(a,0,1)))-v['apex'];dev[a>1]=np.nan
    return result([curve('Minimum deviation',w,dev)],metric('Green deviation',float(np.interp(550,w,dev)),'°'),metric('Angular dispersion',float(dev[0]-dev[-1]),'°'),metric('Screen spread',v['distance']*abs(math.tan(math.radians(dev[0]))-math.tan(math.radians(dev[-1]))),'mm'),image=spectral_image(np.ones_like(w),w))


@register('1-7 1-8',[p('red','Red channel',1,0,1,'',.05),p('green','Green channel',.7,0,1,'',.05),p('blue','Blue channel',.25,0,1,'',.05),p('filter','Green notch strength',0,0,1,'',.05),p('filter_r','Red pass fraction',1,0,1,'',.05),p('filter_g','Green pass fraction',1,0,1,'',.05),p('filter_b','Blue pass fraction',1,0,1,'',.05)],'Wavelength (nm)','Relative spectral power','RGB source / spectral filters','Three ideal Gaussian emission bands and complementary attenuation; display colors are approximate.')
def color_mix(v):
    w=lin(380,780); powers=np.array([v['red'],v['green'],v['blue']]); centers=[630,535,460]; components=[powers[i]*np.exp(-.5*((w-centers[i])/24)**2) for i in range(3)];passes=np.array([v['filter_r'],v['filter_g'],v['filter_b']]);total=np.sum([c*t for c,t in zip(components,passes)],axis=0);total*=1-v['filter']*np.exp(-.5*((w-535)/45)**2)
    mix=powers*passes;mix[1]*=1-v['filter'];img=np.zeros((80,180,3));img[:,:60]=powers;img[:,60:120]=mix;img[:,120:]=np.array([1,1,1])*np.mean(mix)
    return result([curve('Red',w,components[0],'#ff685a'),curve('Green',w,components[1],'#70e583'),curve('Blue',w,components[2],'#609dff'),curve('Filtered mixture',w,total,'#ddd')],metric('R',mix[0]),metric('G',mix[1]),metric('B',mix[2]),image=img)


@register('1-9',[p('source','Source diameter',10,0.01,100,'mm'),p('obstacle','Obstacle width',30,1,200,'mm'),p('a','Source to obstacle',100,1,1000,'mm'),p('b','Obstacle to screen',150,1,1000,'mm')],'Screen coordinate (mm)','Illumination','Extended-source shadow','One-dimensional opaque obstacle and uniformly bright line source.')
def shadow(v):
    m=1+v['b']/v['a']; pen=v['source']*v['b']/v['a'];width=v['obstacle']*m;x=lin(-max(width+pen,20),max(width+pen,20));left=np.maximum(-pen/2,x-width/2);right=np.minimum(pen/2,x+width/2);y=1-np.maximum(0,right-left)/pen
    return result([curve('Illumination',x,y)],metric('Umbra width',max(0,width-pen),'mm'),metric('Penumbra per edge',min(width,pen),'mm'),metric('Total shadow',width+pen,'mm'),image=stripe(y,565))


@register('1-10',[p('reflect','Reflectance',.25,0,1),p('hidden','Hidden object brightness',.9,0,1),p('background','Background brightness',.1,0,1)],'Reflectance','Brightness','Beam splitter superposition','Incoherent reflection and transmission of two independent image sources.')
def ghost(v):
    r=v['reflect'];x=lin(0,1);g=v['hidden']*x;b=v['background']*(1-x);X,Y=np.meshgrid(lin(-1,1,160),lin(-1,1,80));im=v['background']*(1-r)*(0.3+.7*(Y>0))+r*v['hidden']*((X**2+(Y+.1)**2)<.34)
    return result([curve('Ghost',x,g),curve('Background',x,b)],metric('Ghost',r*v['hidden']),metric('Background',(1-r)*v['background']),metric('Combined',r*v['hidden']+(1-r)*v['background']),image=im)


@register('1-11 1-12 2-8',[p('focal','Signed focal length',80,-500,500,'mm'),p('object','Object distance',180,1,1000,'mm'),p('height','Object height',25,1,100,'mm')],'Object distance (mm)','Image distance (mm)','Paraxial thin lens / spherical mirror','Positive focal length is converging; negative is diverging. Zero denotes a plane mirror limit only.')
def imaging(v):
    f,u=v['focal'],v['object'];x=lin(1,1000);den=x-f;y=np.where(np.abs(den)<1e-8,np.nan,f*x/np.where(abs(den)<1e-8,1,den)) if f else -x
    if f: y[np.abs(y)>2500]=np.nan
    image=f*u/(u-f) if f and u!=f else (-u if not f else np.nan);m=-image/u
    return result([curve('Image distance',x,y)],metric('Image distance',image,'mm'),metric('Magnification',m,'×'),metric('Image height',m*v['height'],'mm'))


@register('1-13 2-6 2-11 4-1',[p('angle','Analyzer angle',45,0,180,'°'),power,p('extinction','Extinction ratio',.005,0,.2),p('step','Motor step',5,.1,30,'°')],'Analyzer angle (°)','Relative intensity','Malus’s law / sampled photodiode','Ideal linear polarization with an adjustable extinction floor. Automated bench samples selected angular increments.')
def malus(v):
    f=lambda a:v['power']*(v['extinction']+(1-v['extinction'])*np.cos(np.deg2rad(a))**2);x=lin(0,180);a=np.arange(0,180.01,v['step']);return result([curve('Theory',x,f(x)),curve('Motor samples',a,f(a),'#d9a35f')],metric('Transmitted power',f(v['angle'])),metric('Extinction floor',v['power']*v['extinction']),metric('Sample count',len(a)))


@register('1-14',[p('depth','Optical depth at 550 nm',.7,0,8),p('exponent','Wavelength exponent',4,0,6)],'Wavelength (nm)','Fraction of light','Rayleigh-type scattering','Single-scattering/Beer extinction approximation; actual milk particles can require Mie scattering.')
def scattering(v):
    x=lin(380,780);T=np.exp(-v['depth']*(550/x)**v['exponent']);S=1-T;return result([curve('Transmitted',x,T),curve('Scattered',x,S)],metric('Blue scattered',np.interp(450,x,S)),metric('Red transmitted',np.interp(650,x,T)),metric('Optical depth',v['depth']),image=np.vstack([spectral_image(S,x),spectral_image(T,x)]))


@register('1-15',[p('frequency','Stimulus frequency',12,.1,100,'Hz'),p('decay','Response time',.06,.005,.5,'s'),p('duty','Pulse duty cycle',.5,.05,.95)],'Time (s)','Normalized response','Retinal persistence proxy','First-order temporal response model only; individual color afterimages and Benham-disc perception are not predicted.')
def persistence(v):
    x=lin(0,1,1001);stim=((x*v['frequency'])%1<v['duty']).astype(float);y=np.zeros_like(x);a=1-np.exp(-(x[1]-x[0])/v['decay']);
    for k in range(1,len(x)):y[k]=y[k-1]+a*(stim[k]-y[k-1])
    return result([curve('Stimulus',x,stim),curve('Response',x,y)],metric('Period',1/v['frequency'],'s'),metric('Response time',v['decay'],'s'),metric('Mean response',np.mean(y)))


@register('2-1',[wave,p('lines','Grating density',600,100,2500,'lines/mm'),p('distance','Screen distance',500,10,3000,'mm')],'Diffraction angle (°)','Relative intensity','Grating equation','Ideal grating orders, displayed as narrow peaks; efficiencies are a simple envelope.')
def grating(v):
    d=1/v['lines'];w=v['wavelength']*1e-6;maxm=int(d/w);m=np.arange(-maxm,maxm+1);a=np.rad2deg(np.arcsin(np.clip(m*w/d,-1,1)));x=lin(-89,89,1001);y=sum(np.exp(-.5*((x-t)/.35)**2)/(1+abs(i)) for i,t in zip(m,a));first=math.degrees(math.asin(w/d)) if maxm else np.nan
    return result([curve('Orders',x,y)],metric('First-order angle',first,'°'),metric('First-order offset',v['distance']*math.tan(math.radians(first)),'mm'),metric('Order count',2*maxm+1),image=stripe(y,v['wavelength']))


def spectrum(w,source):
    if source<.5:
        w_m=w*1e-9;val=w_m**-5/np.expm1(np.clip(0.0143878/(w_m*2850),0,700));return val/np.max(val)
    centers={1:[405,436,546,578],2:[589,589.6],3:[450,560],4:[585,603,614,640,650,660]}
    i=int(round(source));return sum(np.exp(-.5*((w-c)/(30 if i==3 and c==560 else 2.2))**2) for c in centers[i])


@register('2-2 3-5',[p('source','Source: 0 tungsten, 1 Hg, 2 Na, 3 LED, 4 Ne',1,0,4,'',1),p('resolution','Instrument width',2,.2,20,'nm'),p('lines','Grating density',600,100,2500,'lines/mm')],'Wavelength (nm)','Relative signal','Synthetic emission spectra and instrument broadening','Representative lines and thermal continuum; these are model spectra and not measured reference files.')
def spectroscopy(v):
    w=lin(380,780,801);y=spectrum(w,v['source']);f=np.fft.fftfreq(len(w),w[1]-w[0]);y=np.fft.ifft(np.fft.fft(y)*np.exp(-2*np.pi**2*(v['resolution']/2.355)**2*f*f)).real;y=np.maximum(0,y);peak=w[np.argmax(y)];q=peak*1e-6*v['lines'];a=math.degrees(math.asin(q)) if q<=1 else np.nan
    return result([curve('Detector spectrum',w,y)],metric('Peak wavelength',peak,'nm'),metric('Resolution',v['resolution'],'nm'),metric('Peak order angle',a,'°'),image=spectral_image(y/np.max(y),w))


@register('2-3',[p('index','Film index',1.33,1,2),p('thickness','Maximum thickness',1200,10,3000,'nm'),p('angle','Internal incidence',0,0,75,'°'),wave],'Film thickness (nm)','Reflected intensity','Thin-film two-beam interference','Equal-amplitude two-beam approximation with a half-cycle reflection phase shift.')
def film(v):
    x=lin(0,v['thickness']);q=4*np.pi*v['index']*x*np.cos(np.deg2rad(v['angle']));y=(1-np.cos(q/v['wavelength']))/2;img=np.stack([(1-np.cos(q/w))/2 for w in [630,535,460]],-1);return result([curve('Monochromatic reflection',x,y)],metric('First bright thickness',v['wavelength']/(4*v['index']*math.cos(math.radians(v['angle']))),'nm'),metric('Max thickness',v['thickness'],'nm'),metric('Fringes',q[-1]/TAU),image=np.tile(img[None,:,:],(80,1,1)))


@register('2-4',[wave,p('radius','Lens radius',1000,50,5000,'mm'),p('gap','Central air gap',0,0,1500,'nm'),p('extent','Screen radius',4,.5,15,'mm')],'Radius (mm)','Reflected intensity','Newton rings, parabolic air gap','Thin-gap approximation t = gap + r² / (2R).')
def newton(v):
    w=v['wavelength']*1e-6;f=lambda r:.5*(1-np.cos(4*np.pi*(v['gap']*1e-6+r*r/(2*v['radius']))/w));x=lin(0,v['extent']);X,Y=np.meshgrid(lin(-v['extent'],v['extent'],120),lin(-v['extent'],v['extent'],120));r=np.hypot(X,Y)
    return result([curve('Radial intensity',x,f(x))],metric('First dark radius (zero gap)',math.sqrt(w*v['radius']),'mm'),metric('Lens radius',v['radius'],'mm'),metric('Central intensity',f(0)),image=f(r)[:,:,None]*rgb(v['wavelength']))


@register('2-5',[p('n1','Incident index',1,1,3),p('n2','Material index',1.5,1,3),angle],'Incidence (°)','Reflectance','Fresnel s/p intensity reflectance','Lossless dielectric interface, including total internal reflection.')
def brewster(v):
    x=lin(0,89.99);a=np.deg2rad(x);s=v['n1']/v['n2']*np.sin(a);ct=np.sqrt(np.clip(1-s*s,0,None));ci=np.cos(a);n1,n2=v['n1'],v['n2'];rs=((n1*ci-n2*ct)/(n1*ci+n2*ct))**2;rp=((n2*ci-n1*ct)/(n2*ci+n1*ct))**2;A=v['angle'];return result([curve('s',x,rs),curve('p',x,rp)],metric('Brewster angle',math.degrees(math.atan(n2/n1)),'°'),metric('s reflectance',np.interp(A,x,rs)),metric('p reflectance',np.interp(A,x,rp)))


@register('2-9',[p('focal','550 nm focal length',100,10,500,'mm'),index,p('dispersion','Cauchy coefficient',.025,0,.15)],'Wavelength (nm)','Focal length (mm)','Thin-lens chromatic aberration','Fixed lens curvature, equivalent optical power proportional to n−1; no off-axis aberrations.')
def chromatic(v):
    w=lin(380,780);n=v['index']+v['dispersion']*((550/w)**2-1);f=v['focal']*(v['index']-1)/np.maximum(n-1,1e-5);return result([curve('Focus',w,f)],metric('Blue focal length',np.interp(450,w,f),'mm'),metric('Red focal length',np.interp(650,w,f),'mm'),metric('Longitudinal color',np.interp(650,w,f)-np.interp(450,w,f),'mm'))


@register('2-10 3-4 4-3',[wave,p('slit','Slit width',.05,.002,2,'mm'),p('spacing','Slit separation',.25,.01,5,'mm'),p('distance','Screen distance',1000,10,5000,'mm'),p('visibility','Interference visibility',1,0,1,'',.05),p('count','Slit count (1 or 2)',2,1,2,'',1),p('marker','Polarizer difference',0,0,90,'°'),p('eraser','Analyzer (−1 absent)',-1,-1,90,'°')],'Screen position (mm)','Normalized intensity','Fraunhofer diffraction and interference','Scalar far-field calculation; polarization eraser is a classical Jones-vector analog.')
def diffraction(v):
    w=v['wavelength']*1e-6;L=v['distance'];d=v['spacing'];a=v['slit'];extent=max(8*w*L/d,3*w*L/a);x=lin(-extent,extent,1001);s=x/np.sqrt(x*x+L*L);env=np.sinc(a*s/w)**2
    if v['count']<1.5:y=env;vis=0
    else:
        p1=1;p2=1;theta=math.radians(v['marker']);vis=v['visibility']*math.cos(theta)
        if v['eraser']>=0:
            A=math.radians(v['eraser']);p1=math.cos(A);p2=math.cos(A-theta);vis=v['visibility']*2*p1*p2/max(p1*p1+p2*p2,1e-15)
        y=env*(p1*p1+p2*p2)/4*(1+vis*np.cos(TAU*d*s/w))
    return result([curve('Intensity',x,y),curve('Single-slit envelope',x,env,'#aaa')],metric('Fringe period',w*L/d,'mm'),metric('First slit minimum',w*L/a,'mm'),metric('Visibility',abs(vis)),image=stripe(y,v['wavelength']))


@register('2-12',[p('excitation','Excitation wavelength',365,300,450,'nm'),p('emission','Emission peak',460,400,750,'nm'),p('yield','Quantum yield',.65,0,1),p('width','Emission width',35,5,100,'nm')],'Wavelength (nm)','Relative emission','Fluorescence spectral model','Parametric Stokes-shifted Gaussian spectrum; material-specific absorption requires measured data.')
def fluorescence(v):
    x=lin(350,800);peak=v['emission'];e=v['yield']*np.exp(-.5*((x-peak)/v['width'])**2);return result([curve('Excitation',x,np.exp(-.5*((x-v['excitation'])/3)**2)),curve('Fluorescence',x,e)],metric('Stokes shift',peak-v['excitation'],'nm'),metric('Quantum yield',v['yield']),metric('Energy efficiency',min(1,v['yield']*v['excitation']/peak)),image=spectral_image(e,x))


@register('2-13 4-8',[p('distance','Link distance',2,.1,20,'m'),p('power','Transmitter power',1,.01,10,'W'),p('baud','Bit rate',1000,10,100000,'bit/s'),p('bandwidth','Receiver bandwidth',3000,10,100000,'Hz'),p('noise','Receiver noise',.015,.0001,1,'relative'),p('ambient','Ambient offset',.05,0,1)],'Time (ms)','Receiver signal','OOK optical link, first-order receiver + seeded noise','Normalized link budget with an inverse-square term, RC receiver, threshold decoding and reproducible Gaussian noise; no hardware driver.')
def lifi(v):
    rng=np.random.default_rng(42);bits=rng.integers(0,2,48);N=20;tx=np.repeat(bits,N);dt=1/(v['baud']*N);x=np.arange(len(tx))*dt*1e3;gain=v['power']/(1+v['distance']**2);y=np.zeros(len(tx));a=1-np.exp(-TAU*v['bandwidth']*dt)
    for i in range(1,len(tx)):y[i]=y[i-1]+a*(gain*tx[i]-y[i-1]);
    rx=y+v['ambient']+rng.normal(0,v['noise'],len(y));decoded=(rx[N//2::N]>v['ambient']+gain/2);ber=np.mean(decoded!=bits);return result([curve('Transmitted',x,tx*gain+v['ambient']),curve('Received',x,rx)],metric('Bit error rate',ber*100,'%'),metric('Received signal',gain),metric('Sampled bits',len(bits)))


@register('2-14',[p('intensity','Source intensity',10,.001,1000,'cd'),p('distance','Distance',1,.05,20,'m')],'Distance (m)','Illuminance (lux)','Inverse-square point source','On-axis illuminance with no angular projection or ambient light.')
def inverse(v):
    x=lin(.05,5);y=v['intensity']/x**2;return result([curve('Illuminance',x,y)],metric('At selected distance',v['intensity']/v['distance']**2,'lx'),metric('At twice distance',v['intensity']/(2*v['distance'])**2,'lx'),metric('Source intensity',v['intensity'],'cd'))


@register('3-1 3-2 4-11',[wave,p('path','Path displacement',1,0,10,'µm'),p('double','Passes (1 or 2)',2,1,2,'',1),p('visibility','Fringe visibility',.9,0,1),p('tilt','Fringe count across screen',6,0,30),p('phase','Phase object shift',0,0,6.283,'rad')],'Path displacement (µm)','Normalized detector power','Two-beam interferometry','Scalar coherent fields; phase and mirror displacement are adjustable. Mechanical-vibration analog only.')
def interferometer(v):
    w=v['wavelength']/1000;passes=v['double'];x=lin(0,max(2,v['path']*1.5));theta=TAU*passes*x/w+v['phase'];y=.5*(1+v['visibility']*np.cos(theta));phase=TAU*passes*v['path']/w+v['phase'];X,Y=np.meshgrid(lin(-.5,.5,180),lin(-.5,.5,100));img=.5*(1+v['visibility']*np.cos(TAU*v['tilt']*X+phase+v['phase']*np.exp(-30*(X*X+Y*Y))))
    return result([curve('Output port 1',x,y),curve('Output port 2',x,1-y)],metric('Fringe count',passes*v['path']/w),metric('Displacement per fringe',w/passes,'µm'),metric('Phase',phase,'rad'),image=img[:,:,None]*rgb(v['wavelength']))


@register('3-3',[wave,p('reflect','Mirror reflectivity',.85,.01,.999),p('gap','Cavity gap',1,.01,20,'mm'),p('index','Cavity index',1,1,3)],'Frequency detuning (GHz)','Transmission','Fabry–Pérot Airy function','Identical lossless mirrors, normal incidence; frequency detuning measured around a resonance.')
def cavity(v):
    R=v['reflect'];fsr=C/(2*v['index']*v['gap']*1e-3)/1e9;finesse=np.pi*np.sqrt(R)/(1-R);x=lin(-2*fsr,2*fsr,1601);F=4*R/(1-R)**2;y=1/(1+F*np.sin(np.pi*x/fsr)**2)
    return result([curve('Transmission',x,y)],metric('Free spectral range',fsr,'GHz'),metric('Finesse',finesse),metric('Approx. linewidth',fsr/finesse,'GHz'))


@register('3-6',[wave,p('stress','Principal stress difference',10,0,100,'MPa'),p('thickness','Sample thickness',5,.1,30,'mm'),p('constant','Stress-optic coefficient',3,0,100,'Brewster'),p('angle','Principal axis angle',45,0,90,'°')],'Stress (MPa)','Normalized intensity','Stress-optic law and crossed polarizers','Uniform-retardance curve; image uses an illustrative spatial stress field, not structural FEA.')
def photoelastic(v):
    x=lin(0,100);factor=np.sin(2*np.deg2rad(v['angle']))**2;ret=lambda s:np.pi*v['constant']*s*v['thickness']/v['wavelength'];y=factor*np.sin(ret(x))**2;X,Y=np.meshgrid(lin(-1,1,180),lin(-1,1,100));stress=v['stress']*(.2+2*np.exp(-5*(X*X+4*Y*Y)))*np.abs(Y+.15);img=np.stack([factor*np.sin(np.pi*v['constant']*stress*v['thickness']/w)**2 for w in [640,530,450]],-1)
    return result([curve('Crossed analyzer',x,y)],metric('Retardation',2*ret(v['stress']),'rad'),metric('Stress',v['stress'],'MPa'),metric('Intensity',factor*np.sin(ret(v['stress']))**2),image=img)


@register('3-7',[p('specific','Specific rotation',66.5,0,200,'°·mL/(g·dm)'),p('concentration','Concentration',.15,0,1,'g/mL'),p('length','Sample length',1,.01,5,'dm'),p('analyzer','Analyzer angle',90,0,180,'°')],'Analyzer angle (°)','Relative intensity','Optical activity / polarimetry','Linear specific rotation; assumes monochromatic light and uniform solution.')
def polarimetry(v):
    a=v['specific']*v['concentration']*v['length'];x=lin(0,180);y=np.cos(np.deg2rad(x-a))**2;return result([curve('Water reference',x,np.cos(np.deg2rad(x))**2),curve('Solution',x,y)],metric('Optical rotation',a,'°'),metric('Dark angle',(90+a)%180,'°'),metric('Intensity',math.cos(math.radians(v['analyzer']-a))**2))


@register('3-8',[p('verdet','Verdet constant',40,0,500,'rad/T/m'),p('field','Magnetic flux density',.3,-2,2,'T'),p('length','Material length',50,1,300,'mm')],'Magnetic field (T)','Crossed analyzer transmission','Faraday rotation','Uniform longitudinal magnetic field and ideal polarizers.')
def faraday(v):
    x=lin(-2,2);k=v['verdet']*v['length']/1000;r=k*v['field'];return result([curve('Transmission',x,np.sin(k*x)**2)],metric('Rotation',math.degrees(r),'°'),metric('Analyzer transmission',math.sin(r)**2),metric('Verdet constant',v['verdet'],'rad/T/m'))


@register('3-9',[wave,p('distance','Observation distance',500,10,2000,'mm'),p('aperture','Illuminated diameter',2,.1,20,'mm'),p('seed','Surface seed',17,1,9999,'',1),p('motion','Motion blur',0,0,8,'pixels')],'Normalized intensity','Probability density','Coherent random-phase speckle','Seeded Fourier-plane speckle and spatial averaging; no measured roughness map.')
def speckle(v):
    rng=np.random.default_rng(int(v['seed']));n=128;X,Y=np.meshgrid(lin(-1,1,n),lin(-1,1,n));ap=(X*X+Y*Y)<.4;field=ap*np.exp(1j*rng.uniform(0,TAU,(n,n)));im=abs(np.fft.fftshift(np.fft.fft2(field)))**2;im/=np.mean(im);motion=v['motion'];fx=np.fft.fftfreq(n);F,G=np.meshgrid(fx,fx);im=np.maximum(0,np.fft.ifft2(np.fft.fft2(im)*np.exp(-2*np.pi**2*motion**2*(F*F+G*G))).real);hist,bins=np.histogram(im,bins=65,range=(0,6),density=True);x=(bins[1:]+bins[:-1])/2
    return result([curve('Intensity histogram',x,hist),curve('Ideal exponential',x,np.exp(-x))],metric('Speckle contrast',np.std(im)/np.mean(im)),metric('Speckle grain',v['wavelength']*1e-6*v['distance']/v['aperture'],'mm'),metric('Mean intensity',np.mean(im)),image=np.clip(im/3,0,1)[:,:,None]*rgb(v['wavelength']))


@register('3-10',[wave,p('angle','Reference angle',12,1,60,'°'),p('phase','Object phase',1,0,6.28,'rad'),p('coherence','Visibility',.9,0,1),p('extent','Recording width',20,1,100,'µm')],'Film position (µm)','Exposure','Off-axis interferometric recording','Scalar single-plane complex object field and reference wave; records fringes, not a 3D material hologram.')
def hologram(v):
    L=v['extent'];w=v['wavelength']/1000;X,Y=np.meshgrid(lin(-L/2,L/2,180),lin(-L/2,L/2,120));obj=np.exp(-((X/L)**2+(Y/L)**2)*16)*np.exp(1j*v['phase']*np.cos(TAU*Y/L));ref=np.exp(1j*TAU*X*np.sin(np.deg2rad(v['angle']))/w);im=(abs(obj)**2+1+2*v['coherence']*np.real(obj*np.conj(ref)))/4
    return result([curve('Central recording line',X[len(Y)//2],im[len(Y)//2])],metric('Carrier period',w/math.sin(math.radians(v['angle'])),'µm'),metric('Visibility',v['coherence']),metric('Peak exposure',np.max(im)),image=im)


@register('3-11',[p('stiffness','Trap stiffness',5,.01,100,'pN/µm'),p('radius','Bead radius',.5,.05,10,'µm'),p('temperature','Temperature',298,100,500,'K'),p('viscosity','Fluid viscosity',1,.1,100,'mPa·s'),p('duration','Observation time',1,.1,10,'s')],'Time (s)','Displacement (µm)','Overdamped Langevin optical trap','Harmonic trap with thermal Brownian motion; stiffness is a supplied parameter, not inferred from laser power.')
def tweezers(v):
    k=v['stiffness']*1e-6;gamma=6*np.pi*v['viscosity']*1e-3*v['radius']*1e-6;variance=1.380649e-23*v['temperature']/k;x=lin(0,v['duration'],801);rho=np.exp(-(x[1]-x[0])*k/gamma);rng=np.random.default_rng(93);y=np.zeros_like(x)
    for i in range(1,len(x)):y[i]=rho*y[i-1]+math.sqrt(variance*(1-rho*rho))*rng.normal()
    return result([curve('Bead displacement',x,y*1e6)],metric('Thermal RMS',math.sqrt(variance)*1e6,'µm'),metric('Relaxation time',gamma/k*1e3,'ms'),metric('Corner frequency',k/(TAU*gamma),'Hz'))


@register('3-12',[p('epsilon','Molar absorptivity',1000,1,100000,'L/mol/cm'),p('concentration','Concentration',.001,0,.1,'mol/L'),p('length','Path length',1,.01,10,'cm'),power],'Concentration (mol/L)','Absorbance','Beer–Lambert law','Monochromatic, homogeneous sample with no scattering or detector saturation.')
def beer(v):
    x=lin(0,max(.005,v['concentration']*2));A=v['epsilon']*v['length']*x;a=v['epsilon']*v['length']*v['concentration'];return result([curve('Absorbance',x,A)],metric('Absorbance',a),metric('Transmission',10**(-a)*100,'%'),metric('Detector power',v['power']*10**(-a)))


@register('4-2',[p('cutoff','Spatial cutoff',12,1,60,'cycles/frame'),p('filter','Filter mode: 0 low-pass, 1 high-pass',0,0,1,'',1),p('frequency','Target grid',16,2,50,'cycles/frame')],'Spatial frequency (cycles/frame)','Transmission / spectrum','2D FFT spatial filtering','Discrete scalar coherent 4f model, hard circular Fourier-plane aperture.')
def fourier(v):
    n=128;X,Y=np.meshgrid(lin(-.5,.5,n),lin(-.5,.5,n));target=(.4+.35*np.cos(TAU*v['frequency']*X)*np.cos(TAU*v['frequency']*Y)+.25*(X**2+Y**2<.1)).clip(0,1);F=np.fft.fftshift(np.fft.fft2(target));coords=np.arange(n)-n//2;U,V=np.meshgrid(coords,coords);r=np.hypot(U,V);mask=(r<=v['cutoff']) if v['filter']<.5 else (r>v['cutoff']);output=abs(np.fft.ifft2(np.fft.ifftshift(F*mask)));image=np.concatenate([target,np.clip(np.log1p(abs(F))/np.log1p(np.max(abs(F))),0,1),output],axis=1);x=lin(0,64);return result([curve('Filter response',x,(x<=v['cutoff']).astype(float) if v['filter']<.5 else (x>v['cutoff']).astype(float))],metric('Input power',np.mean(target**2)),metric('Output power',np.mean(output**2)),metric('Cutoff',v['cutoff'],'cycles/frame'),image=image,details='Image panels: input | Fourier spectrum | reconstructed output.')


@register('4-4',[wave,p('flux','Photon arrival rate',1000,0,100000,'1/s'),p('efficiency','Detector efficiency',.6,0,1),p('dark','Dark count rate',20,0,1000,'1/s'),p('gate','Gate duration',10,.01,100,'ms'),p('gates','Number of gates',300,10,5000,'',1)],'Counts per gate','Probability','Poisson photon counting / SPAD','Seeded classical photon statistics and detector efficiency, with no dead-time, afterpulsing or quantum coincidence source.')
def photon(v):
    expected=(v['flux']*v['efficiency']+v['dark'])*v['gate']/1000;rng=np.random.default_rng(7);counts=rng.poisson(expected,int(v['gates']));mu=max(expected,1e-15);lo=max(0,int(mu-5*math.sqrt(mu)));hi=max(lo+5,int(mu+5*math.sqrt(mu))+1,int(counts.max()));x=np.arange(lo,hi+1);prob=np.exp(x*np.log(mu)-mu-np.array([math.lgamma(i+1) for i in x]));hist=np.array([np.mean(counts==i) for i in x]);return result([curve('Poisson prediction',x,prob),curve('Sampled counts',x,hist)],metric('Mean count',np.mean(counts)),metric('Variance',np.var(counts)),metric('Photon energy',H*C/(v['wavelength']*1e-9),'J'))


@register('4-5',[wave,p('bandwidth','Source spectral width',30,1,200,'nm'),p('layer1','First layer',100,0,500,'µm'),p('layer2','Second layer',170,0,500,'µm'),p('reflect','Second layer reflectivity',.4,0,1)],'Reference mirror position (µm)','Fringe envelope','Gaussian low-coherence interferometry','Illustrative coherent envelope from two reflecting interfaces, in air. No medical imaging or tissue model.')
def oct_model(v):
    lc=.44*(v['wavelength']/1000)**2/(v['bandwidth']/1000);x=lin(0,max(250,v['layer1'],v['layer2'])+5*lc,2501);a=np.exp(-4*np.log(2)*((x-v['layer1'])/lc)**2);b=v['reflect']*np.exp(-4*np.log(2)*((x-v['layer2'])/lc)**2);return result([curve('Depth signal',x,a+b)],metric('Coherence resolution',lc,'µm'),metric('Layer separation',abs(v['layer2']-v['layer1']),'µm'),metric('Depth peaks',2 if abs(v['layer2']-v['layer1'])>lc else 1))


@register('4-6',[wave,p('frequency','Vibration frequency',120,1,1000,'Hz'),p('amplitude','Vibration amplitude',.05,.001,2,'µm'),p('rate','Sample rate',5000,200,20000,'Hz'),p('noise','Detector noise',.02,0,.5)],'Frequency (Hz)','FFT magnitude','Interferometric vibrometry / FFT','Calibrated displacement signal with additive detector noise; reports aliasing if undersampled.')
def vibrometer(v):
    fs=v['rate'];t=np.arange(min(8192,int(fs*.5)))/fs;phase=4*np.pi*v['amplitude']*np.sin(TAU*v['frequency']*t)/(v['wavelength']/1000);rng=np.random.default_rng(9);sig=phase+rng.normal(0,v['noise'],len(t));f=np.fft.rfftfreq(len(t),1/fs);a=abs(np.fft.rfft((sig-np.mean(sig))*np.hanning(len(t))))/len(t)*4;peak=f[np.argmax(a[1:])+1];return result([curve('Displacement spectrum',f,a)],metric('Detected frequency',peak,'Hz'),metric('Peak Doppler shift',4*np.pi*v['frequency']*v['amplitude']/(v['wavelength']/1000),'Hz'),metric('Nyquist limit',fs/2,'Hz'))


@register('4-7 4-10',[p('frequency','First grid',18,1,80,'cycles/frame'),p('second','Second grid',20,1,80,'cycles/frame'),p('angle','Grid rotation',8,0,90,'°'),p('phase','Relative phase',0,0,6.28,'rad')],'Spatial frequency (cycles/frame)','Fourier magnitude','Periodic structured illumination / grating stack','Multiplicative thin patterned masks and Fourier spectrum; no full 3D photonic band structure or SIM reconstruction.')
def moire(v):
    n=160;X,Y=np.meshgrid(lin(-.5,.5,n),lin(-.5,.5,n));a=math.radians(v['angle']);q=v['frequency'];r=v['second'];im=(.5+.5*np.cos(TAU*q*X))*(.5+.5*np.cos(TAU*r*(X*np.cos(a)+Y*np.sin(a))+v['phase']));s=abs(np.fft.fftshift(np.fft.fft2(im-np.mean(im))));row=np.max(s,axis=0);row/=max(row.max(),1e-9);x=np.arange(n)-n//2;beat=math.hypot(q-r*math.cos(a),r*math.sin(a));return result([curve('Spatial spectrum',x,row)],metric('Beat frequency',beat,'cycles/frame'),metric('Beat spacing',1/beat if beat else np.nan,'frame'),metric('Relative angle',v['angle'],'°'),image=im)


@register('4-9',[p('sample','Sample class: 0 red, 1 green, 2 blue',1,0,2,'',1),p('noise','Spectral noise',.1,0,.5),p('train','Training spectra per class',20,3,100,'',1),p('neighbors','Nearest neighbors',3,1,9,'',1)],'Wavelength (nm)','Reflectance','Synthetic spectral classifier (k-NN)','Actual nearest-neighbor classification on generated training and holdout spectra. Experimental material identification needs measured labeled spectra.')
def classifier(v):
    rng=np.random.default_rng(25);w=lin(400,700,81);centers=[620,540,460];base=np.array([.1+.8*np.exp(-.5*((w-c)/45)**2) for c in centers]);n=int(v['train']);train=np.repeat(base,n,axis=0)+rng.normal(0,v['noise'],(3*n,len(w)));labels=np.repeat(np.arange(3),n);test=np.repeat(base,30,axis=0)+rng.normal(0,v['noise'],(90,len(w)));truth=np.repeat(np.arange(3),30);sample=base[int(v['sample'])]+rng.normal(0,v['noise'],len(w));k=min(len(train),int(v['neighbors']));classify=lambda a:np.argmax(np.bincount(labels[np.argsort(np.sum((train-a)**2,axis=1))[:k]],minlength=3));pred=classify(sample);accuracy=np.mean([classify(a)==b for a,b in zip(test,truth)]);return result([curve('Unknown sample',w,sample),*[curve(f'Class {i}',w,a) for i,a in enumerate(base)]],metric('Predicted class',pred),metric('Held-out accuracy',100*accuracy,'%'),metric('Training samples',len(train)))


additional('netra','NETRA · PrivateView waveguide','Monochrome green MicroLED, collimator, reflective waveguide, directional output coupler, AR coatings, baffles, polarization control, eye pupil and external photodetector.', 'Evaluate directional pupil delivery, eyebox coverage and world-side stray-light sensitivity.', 'Ray geometry, angular throughput and leakage budget.')
@register('netra',[p('relief','Eye relief',18,5,40,'mm'),p('eyebox','Eyebox width',12,2,30,'mm'),p('height','Eyebox height',10,2,25,'mm'),p('pupil','Pupil diameter',4,1,8,'mm'),p('fov','Diagonal FOV',25,5,60,'°'),p('coupler','Coupler width',16,2,40,'mm'),p('cone','Output cone half-angle',25,2,60,'°'),p('coupling','Coupling efficiency',.7,0,1),p('coating','Lens transparency',.92,0,1),p('leak','World-side leakage fraction',.005,0,.2),p('baffle','Stray suppression',.8,0,1),p('alignment','Horizontal eye offset',0,-15,15,'mm'),p('resolution_x','Horizontal resolution',640,16,4096,'px',1),p('resolution_y','Vertical resolution',480,16,4096,'px',1),p('virtual_distance','Virtual image distance (0 = infinity)',0,0,50,'m'),p('observer','External observer angle',0,-90,90,'°'),p('limit','Leakage budget target',.1,0,20,'%')],'Pupil position (mm)','Relative collected power','Directional waveguide and eyebox budget','Geometric 2D uniform-emitter model with a supplied stray-light fraction. The diagonal field angle is used as a conservative horizontal-edge angle. Does not predict grating efficiency, pupil image resolution, eye safety or actual product privacy.')
def netra(v):
    L=v['relief'];half=v['coupler']/2;cone=math.tan(math.radians(v['cone']));field=math.radians(v['fov']/2);x=lin(-30,30);emitter=lin(-half,half,121);pupil=v['pupil']/2
    def collect(positions,theta):
        a=np.asarray(positions)[:,None]-emitter[None,:];low=(a-pupil)/L;high=(a+pupil)/L;center=math.tan(theta);left=np.maximum(low,center-cone);right=np.minimum(high,center+cone);capture=np.maximum(0,right-left)/(2*cone);return np.mean(capture,axis=1)*v['coupling']*(1-v['leak'])
    center=collect(x,0);edge1=collect(x,field);edge2=collect(x,-field);test=lin(-v['eyebox']/2,v['eyebox']/2,121)+v['alignment'];minimum=np.min(np.minimum(collect(test,field),collect(test,-field)));peak=np.max(center);external=v['leak']*(1-v['baffle']);angle=np.linspace(-90,90,181);leak=external*np.cos(np.deg2rad(angle))**2;coverage=100*minimum/max(peak,1e-9);observer_signal=100*external*math.cos(math.radians(v['observer']))**2;diag_pixels=math.hypot(v['resolution_x'],v['resolution_y']);angular_pitch=60*v['fov']/diag_pixels
    Y,X=np.meshgrid(lin(-v['height']/2,v['height']/2,80),lin(-v['eyebox']/2,v['eyebox']/2,160),indexing='ij');image=collect(X[0]+v['alignment'],0)[None,:]*np.exp(-.5*(Y/max(v['height']/2,1))**2)/max(peak,1e-9)
    rays=[]
    for origin in lin(-half,half,7):
        for a in [-field,0,field]:rays.append([float(origin),float(origin+L*math.tan(a))])
    return result([curve('On-axis',x,center),curve('Field edge +',x,edge1),curve('Field edge −',x,edge2)],metric('Worst / peak horizontal throughput',coverage,'%'),metric('World-side leakage budget',100*external,'%'),metric('Clear transmission',100*v['coating'],'%'),metric('Angular pixel pitch',angular_pitch,'arcmin'),metric('Virtual image vergence',0 if v['virtual_distance']==0 else 1/v['virtual_distance'],'D'),image=image[:,:,None]*rgb(532),details='Eyebox image is an illustrative separable vertical rolloff; horizontal collection is computed from the coupler and pupil. External leakage is an input budget, not measured performance.')|{'layout':{'relief':L,'coupler':v['coupler'],'eyebox':v['eyebox'],'pupil':v['pupil'],'alignment':v['alignment'],'rays':rays,'external':external,'angles':angle.tolist(),'leak':(leak*100).tolist(),'observer':v['observer'],'observer_signal':observer_signal,'limit':v['limit']}}


additional('gaussian','Gaussian beam propagation','Coherent source, focusing objective, beam profiler, translation stage.', 'Measure beam radius, divergence and Rayleigh range.', 'Paraxial Gaussian beam equation.')
@register('gaussian',[wave,p('waist','Beam waist',.025,.001,2,'mm'),p('m2','Beam quality M²',1,1,10),p('distance','Axial position',50,0,1000,'mm')],'Axial position (mm)','Beam radius (mm)','Gaussian beam propagation','Paraxial M² beam-envelope approximation in a homogeneous medium.')
def gaussian(v):
    w=v['wavelength']*1e-6;zr=np.pi*v['waist']**2/(v['m2']*w);x=lin(-max(3*zr,v['distance']),max(3*zr,v['distance']));a=v['waist']*np.sqrt(1+(x/zr)**2);return result([curve('Upper envelope',x,a),curve('Lower envelope',x,-a)],metric('Rayleigh range',zr,'mm'),metric('Divergence',v['m2']*w/(np.pi*v['waist'])*1000,'mrad'),metric('Beam radius',v['waist']*math.sqrt(1+(v['distance']/zr)**2),'mm'))


additional('mtf','Diffraction-limited imaging / MTF','Objective, circular pupil, resolution target, camera.', 'Investigate diffraction-limited spatial resolution and contrast.', 'Airy disk and incoherent circular-pupil MTF.')
@register('mtf',[wave,p('na','Numerical aperture',.25,.005,.99),p('frequency','Test frequency',300,0,5000,'cycles/mm')],'Spatial frequency (cycles/mm)','MTF','Circular pupil diffraction','Incoherent, aberration-free circular pupil.')
def mtf(v):
    w=v['wavelength']*1e-6;fc=2*v['na']/w;x=lin(0,fc*1.2);q=np.minimum(1,x/fc);y=2/np.pi*(np.arccos(q)-q*np.sqrt(1-q*q));f=min(1,v['frequency']/fc);return result([curve('MTF',x,y)],metric('Cutoff',fc,'cycles/mm'),metric('Rayleigh resolution',.61*w/v['na']*1000,'µm'),metric('Test contrast',2/np.pi*(math.acos(f)-f*math.sqrt(1-f*f))))


additional('rc','RC low-pass filter','Resistor, capacitor, function generator, oscilloscope.', 'Explore cutoff frequency and phase shift.', 'First-order AC response.')
@register('rc',[p('resistance','Resistance',1000,1,1e7,'Ω'),p('capacitance','Capacitance',.1,.000001,1000,'µF'),p('frequency','Test frequency',1000,1,1e7,'Hz')],'Frequency (Hz)','Magnitude (dB)','RC transfer function','Ideal lumped components with no parasitic impedance.')
def rc(v):
    fc=1/(TAU*v['resistance']*v['capacitance']*1e-6);x=lin(0,fc*10);y=-10*np.log10(1+(x/fc)**2);q=v['frequency']/fc;return result([curve('Low-pass',x,y)],metric('Cutoff',fc,'Hz'),metric('Gain',-10*math.log10(1+q*q),'dB'),metric('Phase',-math.degrees(math.atan(q)),'°'))


additional('beam','Cantilever beam bending','Cantilever, applied load, ruler, deflection sensor.', 'Calculate deflection, bending stress, and elastic stiffness.', 'Euler–Bernoulli beam theory.')
@register('beam',[p('length','Beam length',200,10,2000,'mm'),p('width','Beam width',20,1,200,'mm'),p('height','Beam thickness',4,.5,100,'mm'),p('modulus','Young modulus',70,.01,400,'GPa'),p('load','End force',5,0,1000,'N')],'Beam coordinate (mm)','Deflection (mm)','Euler–Bernoulli cantilever','Small-deflection, linearly elastic rectangular beam with a static end load.')
def beam(v):
    L=v['length'];I=v['width']*v['height']**3/12;E=v['modulus']*1000;F=v['load'];x=lin(0,L);y=F*x*x*(3*L-x)/(6*E*I);return result([curve('Deflection',x,y)],metric('Tip deflection',y[-1],'mm'),metric('Root bending stress',F*L*v['height']/(2*I),'MPa'),metric('Area moment',I,'mm⁴'))


additional('thermal','Transient heat transfer','Heated object, ambient fluid, thermometer, timer.', 'Compare cooling rates, heat capacity and convection.', 'Lumped heat-capacity model.')
@register('thermal',[p('initial','Initial temperature',80,-100,500,'°C'),p('ambient','Ambient temperature',22,-100,500,'°C'),p('mass','Mass',.1,.001,100,'kg'),p('specific','Specific heat',900,10,5000,'J/kg/K'),p('conductance','Heat conductance',.5,.001,100,'W/K'),p('duration','Duration',600,1,10000,'s')],'Time (s)','Temperature (°C)','Newton cooling','Lumped uniform temperature and constant heat conductance.')
def cooling(v):
    tau=v['mass']*v['specific']/v['conductance'];x=lin(0,v['duration']);y=v['ambient']+(v['initial']-v['ambient'])*np.exp(-x/tau);return result([curve('Object',x,y)],metric('Time constant',tau,'s'),metric('Final temperature',y[-1],'°C'),metric('Initial heat flow',(v['initial']-v['ambient'])*v['conductance'],'W'))


additional('fluid','Pipe flow and Reynolds number','Pipe, fluid reservoir, flow meter, pressure taps.', 'Compare viscous flow, Reynolds number and pressure losses.', 'Darcy–Weisbach pressure loss with smooth-pipe correlations.')
@register('fluid',[p('diameter','Pipe diameter',10,.1,500,'mm'),p('length','Pipe length',1,.01,100,'m'),p('density','Density',998,.1,20000,'kg/m³'),p('viscosity','Dynamic viscosity',1,.01,10000,'mPa·s'),p('velocity','Flow velocity',.5,.001,30,'m/s')],'Velocity (m/s)','Pressure drop (Pa)','Pipe pressure loss','Fully developed smooth-pipe approximation; transition region is interpolated and fittings are omitted.')
def fluid(v):
    D=v['diameter']/1000;mu=v['viscosity']*.001;rho=v['density'];x=lin(.001,max(2,v['velocity']*2));re=rho*x*D/mu;lam=64/re;turb=.3164/re**.25;blend=np.clip((re-2300)/1700,0,1);f=lam*(1-blend)+turb*blend;y=f*v['length']/D*rho*x*x/2;Re=rho*v['velocity']*D/mu;return result([curve('Pressure drop',x,y)],metric('Reynolds number',Re),metric('Pressure loss',np.interp(v['velocity'],x,y),'Pa'),metric('Volume flow',v['velocity']*np.pi*D*D/4*60000,'L/min'))


CATALOG = GUIDE + EXTRA
# Different guide demonstrations use shared physical engines with appropriate defaults.
PRESETS = {'1-8':{'red':1,'green':1,'blue':1,'filter_r':.08,'filter_g':.9,'filter_b':.9},'1-11':{'focal':-80},'1-13':{'angle':90},'2-7':{'core':1.49,'clad':1.40},'2-8':{'focal':120},'2-10':{'count':1},'2-11':{'angle':60},'3-2':{'double':1,'phase':1.2},'4-3':{'marker':90,'eraser':45},'4-10':{'angle':25,'second':18},'4-11':{'path':.05,'tilt':3},'4-1':{'step':10}}


def catalog():
    records=[]
    for item in CATALOG:
        identifier=item['id'];model=MODELS[identifier]
        params=[dict(parameter,default=PRESETS.get(identifier,{}).get(parameter['key'],parameter['default'])) for parameter in model['params']]
        records.append(dict(item,params=params,model=model['model'],note=model['note'],x=model['x'],y=model['y']))
    return records


def run_experiment(data):
    identifier=data.get('id');model=MODELS.get(identifier)
    if model is None:raise ValueError('Unknown experiment')
    provided=data.get('values',{});values={}
    for param in model['params']:
        key=param['key'];value=float(provided.get(key,PRESETS.get(identifier,{}).get(key,param['default'])))
        if not np.isfinite(value) or not param['min']<=value<=param['max']:raise ValueError(f"{param['label']} must be within {param['min']} and {param['max']}")
        if param['step']==1 and key in ('count','double','source','seed','gates','train','neighbors','sample','filter'):value=round(value)
        values[key]=value
    output=model['fn'](values)
    noise=float(data.get('noise',0))
    if not 0<=noise<=.25:raise ValueError('Instrument noise must be 0–0.25')
    if noise and output['series']:
        original=output['series'][0]; points=np.array([[a,b] for a,b in original['points'] if b is not None]);rng=np.random.default_rng(int(data.get('seed',1)))
        if len(points):
            sample=points[::max(1,len(points)//60)];scale=max(float(np.ptp(points[:,1])),1e-12);output['series'].append(curve('Instrument samples',sample[:,0],sample[:,1]+rng.normal(0,scale*noise,len(sample)),'#f5bf76'))
    output.update(x=model['x'],y=model['y'],model=model['model'],note=model['note'])
    return output


def sweep(data):
    identifier=data.get('id');model=MODELS.get(identifier)
    if model is None:raise ValueError('Unknown experiment')
    key=data.get('parameter');param=next((p for p in model['params'] if p['key']==key),None)
    if param is None:raise ValueError('Choose an adjustable parameter')
    start=float(data['start']);end=float(data['end']);count=int(data.get('count',21));metric_index=int(data.get('metric',0))
    if not param['min']<=start<end<=param['max'] or not 2<=count<=100:raise ValueError('Sweep range or sample count is invalid')
    values=dict(data.get('values',{}));xs=lin(start,end,count);ys=[];label='';unit=''
    for x in xs:
        values[key]=float(x);out=run_experiment({'id':identifier,'values':values});m=out['metrics'][metric_index];ys.append(m['value'] if m['value'] is not None else np.nan);label=m['label'];unit=m['unit']
    return dict(series=[curve(label,xs,ys)],x=param['label']+(' ('+param['unit']+')' if param['unit'] else ''),y=label+(' ('+unit+')' if unit else ''),metrics=[metric('Sweep samples',count)],model='Parameter sweep',note='Calculated model outputs at controlled parameter values.')
