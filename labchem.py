"""Composable virtual aqueous laboratory.

Amounts are in moles, liquid volume in mL, temperature in Celsius, and mass
in grams. The equilibrium model uses total component balances, electroneutrality,
and ideal solubility products. Equipment actions operate on the saved bench state.
"""

import copy
import math
import re

R = 8.314462618
KW = 1e-14

# Limiting ionic conductivities (S cm²/mol) and representative optical properties.
IONS = {
    'Na+': (1, 22.990, 50.1), 'K+': (1, 39.098, 73.5),
    'Cl-': (-1, 35.453, 76.3), 'NO3-': (-1, 62.005, 71.5),
    'Ag+': (1, 107.868, 61.9), 'Ba2+': (2, 137.327, 127.2),
    'Ca2+': (2, 40.078, 119.0), 'Cu2+': (2, 63.546, 107.2),
    'I-': (-1, 126.904, 76.8), 'Mg2+': (2, 24.305, 106.0),
    'Fe3+': (3, 55.845, 204.0), 'Zn2+': (2, 65.38, 105.6),
}
# Acid families: label, pKa values, charge of fully protonated form, component mass,
# limiting conductivities for the successive forms.
FAMILIES = {
    'acetate': ('Acetate family', [4.76], 0, 60.052, [0,40.9]),
    'ammonia': ('Ammonia family', [9.25], 1, 17.031, [73.5,0]),
    'carbonate': ('Carbonate family', [6.35,10.33], 0, 62.025, [0,44.5,138.6]),
    'sulfate': ('Sulfate family', [1.99], -1, 97.07, [50,160]),
    'phosphate': ('Phosphate family', [2.15,7.20,12.35], 0, 97.994, [0,33,114,207]),
}
NEUTRALS = {
    'sucrose': ('Sucrose',342.297,0,0,0,'#d6e9ed'),
    'glucose': ('Glucose',180.156,0,0,0,'#d6e9ed'),
    'ethanol': ('Ethanol',46.069,0,0,0,'#d6e9ed'),
    'blue_dye': ('Model blue dye',500,620,35,25000,'#278bd8'),
    'red_dye': ('Model red dye',500,520,35,20000,'#e75b68'),
    'yellow_dye': ('Model yellow dye',500,430,30,18000,'#e5be3d'),
}


def stock(id,name,formula,group,molar_mass,components,default=.1,density=1.0,solid=True):
    return dict(id=id,name=name,formula=formula,group=group,molar_mass=molar_mass,
                components=components,default=default,density=density,solid=solid)


STOCKS = [
    stock('water','Distilled water','H₂O','Solvent',18.015,{},0,1,False),
    stock('hcl','Hydrochloric acid','HCl','Acids',36.461,{'Cl-':1},.1,1,False),
    stock('hno3','Nitric acid','HNO₃','Acids',63.012,{'NO3-':1},.1,1,False),
    stock('h2so4','Sulfuric acid','H₂SO₄','Acids',98.079,{'sulfate':1},.1,1,False),
    stock('acetic','Acetic acid','CH₃COOH','Acids',60.052,{'acetate':1},.1,1,False),
    stock('phosphoric','Phosphoric acid','H₃PO₄','Acids',97.994,{'phosphate':1},.1,1,False),
    stock('naoh','Sodium hydroxide','NaOH','Bases',39.997,{'Na+':1},.1),
    stock('koh','Potassium hydroxide','KOH','Bases',56.106,{'K+':1},.1),
    stock('ammonia','Ammonia solution','NH₃','Bases',17.031,{'ammonia':1},.1,1,False),
    stock('nacl','Sodium chloride','NaCl','Salts',58.443,{'Na+':1,'Cl-':1},.1),
    stock('kcl','Potassium chloride','KCl','Salts',74.551,{'K+':1,'Cl-':1},.1),
    stock('kno3','Potassium nitrate','KNO₃','Salts',101.103,{'K+':1,'NO3-':1},.1),
    stock('agno3','Silver nitrate','AgNO₃','Salts',169.873,{'Ag+':1,'NO3-':1},.05),
    stock('bacl2','Barium chloride','BaCl₂','Salts',208.233,{'Ba2+':1,'Cl-':2},.05),
    stock('cacl2','Calcium chloride','CaCl₂','Salts',110.984,{'Ca2+':1,'Cl-':2},.1),
    stock('mgcl2','Magnesium chloride','MgCl₂','Salts',95.211,{'Mg2+':1,'Cl-':2},.1),
    stock('na2so4','Sodium sulfate','Na₂SO₄','Salts',142.04,{'Na+':2,'sulfate':1},.1),
    stock('cuso4','Copper(II) sulfate','CuSO₄','Salts',159.609,{'Cu2+':1,'sulfate':1},.1),
    stock('ki','Potassium iodide','KI','Salts',166.003,{'K+':1,'I-':1},.1),
    stock('na2co3','Sodium carbonate','Na₂CO₃','Salts',105.988,{'Na+':2,'carbonate':1},.1),
    stock('nahco3','Sodium bicarbonate','NaHCO₃','Salts',84.007,{'Na+':1,'carbonate':1},.1),
    stock('naac','Sodium acetate','CH₃COONa','Salts',82.034,{'Na+':1,'acetate':1},.1),
    stock('nh4cl','Ammonium chloride','NH₄Cl','Salts',53.491,{'ammonia':1,'Cl-':1},.1),
    stock('fecl3','Iron(III) chloride','FeCl₃','Salts',162.204,{'Fe3+':1,'Cl-':3},.05),
    stock('zncl2','Zinc chloride','ZnCl₂','Salts',136.286,{'Zn2+':1,'Cl-':2},.1),
    stock('na3po4','Sodium phosphate','Na₃PO₄','Salts',163.94,{'Na+':3,'phosphate':1},.1),
    stock('sucrose','Sucrose','C₁₂H₂₂O₁₁','Neutral solutes',342.297,{'sucrose':1},.1),
    stock('glucose','Glucose','C₆H₁₂O₆','Neutral solutes',180.156,{'glucose':1},.1),
    stock('ethanol','Ethanol (dilute)','C₂H₅OH','Neutral solutes',46.069,{'ethanol':1},.1,1,False),
    stock('blue_dye','Blue model dye','Dye B','Optical samples',500,{'blue_dye':1},.00005,1,False),
    stock('red_dye','Red model dye','Dye R','Optical samples',500,{'red_dye':1},.00005,1,False),
    stock('yellow_dye','Yellow model dye','Dye Y','Optical samples',500,{'yellow_dye':1},.00005,1,False),
]

SOLIDS = {
    'NaCl(s)': {'name':'Sodium chloride crystals','mass':58.443,'ksp':36.0,'consume':{'Na+':1,'Cl-':1},'activities':{'Na+':1,'Cl-':1},'color':'#f2eee5'},
    'AgCl': {'name':'Silver chloride','mass':143.321,'ksp':1.77e-10,'consume':{'Ag+':1,'Cl-':1},'activities':{'Ag+':1,'Cl-':1},'color':'#eee9da'},
    'AgI': {'name':'Silver iodide','mass':234.772,'ksp':8.3e-17,'consume':{'Ag+':1,'I-':1},'activities':{'Ag+':1,'I-':1},'color':'#e6d36d'},
    'BaSO4': {'name':'Barium sulfate','mass':233.39,'ksp':1.1e-10,'consume':{'Ba2+':1,'sulfate':1},'activities':{'Ba2+':1,'SO4--':1},'color':'#f0eee5'},
    'CaCO3': {'name':'Calcium carbonate','mass':100.087,'ksp':3.3e-9,'consume':{'Ca2+':1,'carbonate':1},'activities':{'Ca2+':1,'CO3--':1},'color':'#f1eee5'},
    'Cu(OH)2': {'name':'Copper hydroxide','mass':97.56,'ksp':2.2e-20,'consume':{'Cu2+':1},'activities':{'Cu2+':1,'OH-':2},'color':'#48a9de'},
    'Mg(OH)2': {'name':'Magnesium hydroxide','mass':58.319,'ksp':5.6e-12,'consume':{'Mg2+':1},'activities':{'Mg2+':1,'OH-':2},'color':'#f3eee2'},
    'Zn(OH)2': {'name':'Zinc hydroxide','mass':99.396,'ksp':3e-17,'consume':{'Zn2+':1},'activities':{'Zn2+':1,'OH-':2},'color':'#f1eee7'},
}

EQUIPMENT = {
    'beaker': ('Beaker',250,65,True,'Container'), 'flask': ('Erlenmeyer flask',250,82,True,'Container'),
    'test_tube': ('Test tube',25,12,True,'Container'), 'cylinder': ('Graduated cylinder',100,54,True,'Container'),
    'volumetric': ('Volumetric flask',100,60,True,'Container'), 'burette': ('Burette',50,62,True,'Dispensing'),
    'pipette': ('Pipette',10,9,True,'Dispensing'), 'cuvette': ('Spectrometer cuvette',4,3,True,'Container'),
    'vial': ('Sample vial',50,30,True,'Container'), 'dish': ('Evaporating dish',100,45,True,'Container'),
    'gas_syringe': ('Gas syringe',100,30,True,'Gas measurement'), 'funnel': ('Filter funnel',0,20,False,'Separation'),
    'balance': ('Digital balance',0,0,False,'Measurement'), 'ph_meter': ('pH meter',0,0,False,'Measurement'),
    'thermometer': ('Thermometer',0,0,False,'Measurement'), 'conductivity': ('Conductivity meter',0,0,False,'Measurement'),
    'spectrometer': ('Spectrophotometer',0,0,False,'Measurement'), 'hotplate': ('Hot plate',0,0,False,'Heating'),
    'stirrer': ('Magnetic stirrer',0,0,False,'Mixing'), 'calorimeter': ('Calorimeter',250,100,True,'Container'),
    'timer': ('Stopwatch',0,0,False,'Measurement'), 'wash_bottle': ('Wash bottle',500,40,True,'Dispensing'),
}
INDICATORS = {'universal':'Universal indicator','phenolphthalein':'Phenolphthalein','bromothymol':'Bromothymol blue','methyl_orange':'Methyl orange'}
ELECTRODES = {'zinc':('Zinc','Zn2+',2,-.762), 'copper':('Copper','Cu2+',2,.340),
              'silver':('Silver','Ag+',1,.800), 'magnesium':('Magnesium','Mg2+',2,-2.372)}
EQUIPMENT.update({'voltmeter':('Voltmeter',0,0,False,'Electrochemistry'),
                  'salt_bridge':('Salt bridge',0,0,False,'Electrochemistry')})
for metal,(name,*_) in ELECTRODES.items():
    EQUIPMENT[metal+'_electrode']=(name+' electrode',0,0,False,'Electrochemistry')
PRESETS = [
    ('empty','Empty laboratory','Add equipment and chemicals to design an experiment from scratch.'),
    ('blank','Starter laboratory','Begin with two containers and a pH meter.'),
    ('acid_base','Acid-base titration','Titrate hydrochloric acid with sodium hydroxide; record the pH curve.'),
    ('weak_acid','Weak acid titration','Compare acetic acid and hydroxide; observe buffering and equivalence.'),
    ('buffer','Buffer solution','Add acid or base to an acetate buffer and measure pH.'),
    ('precipitation','Silver chloride precipitation','Mix ionic solutions and collect precipitate using a filter.'),
    ('gravimetric','Gravimetric analysis','Precipitate barium sulfate and compare the solid mass with stoichiometry.'),
    ('gas','Carbonate and CO₂','Mix carbonate with acid and collect evolved carbon dioxide in a gas syringe.'),
    ('calorimetry','Neutralization calorimetry','Mix acid and base, observe temperature, and measure heat transfer.'),
    ('dilution','Serial dilution','Prepare concentrations using measured volume transfers.'),
    ('spectroscopy','Absorbance and concentration','Make dye solutions and measure the visible absorption spectrum.'),
    ('conductivity','Electrolyte versus nonelectrolyte','Compare salt and sucrose solutions using the conductivity meter.'),
    ('evaporation','Evaporation and concentration','Heat a salt solution and observe concentration changes.'),
    ('galvanic','Galvanic cell','Connect zinc and copper half-cells and measure the open-circuit voltage.'),
]


def val(data,key,default,lo,hi):
    x=float(data.get(key,default))
    if not math.isfinite(x) or not lo<=x<=hi:raise ValueError(f'{key} must be in [{lo}, {hi}]')
    return x


def catalog():
    return {'stocks':copy.deepcopy(STOCKS), 'equipment':[dict(id=k,name=v[0],capacity=v[1],tare=v[2],container=v[3],group=v[4]) for k,v in EQUIPMENT.items()],
            'indicators':INDICATORS,'presets':[dict(id=i,name=n,description=d) for i,n,d in PRESETS],
            'solids':[dict(id=k,name=v['name'],molar_mass=v['mass'],color=v['color']) for k,v in SOLIDS.items()]}


def clean_amounts(amounts):
    return {key:max(0.0,float(value)) for key,value in amounts.items() if float(value)>1e-15}


def add_amounts(destination,source,scale=1):
    for key,amount in source.items():destination[key]=destination.get(key,0)+amount*scale


def new_equipment(state,kind,name=None,capacity=None,x=None,y=None):
    if kind not in EQUIPMENT:raise ValueError('Unknown instrument')
    if len(state['equipment'])>=60:raise ValueError('The bench supports up to 60 pieces of equipment')
    meta=EQUIPMENT[kind];uid=state['next_id'];state['next_id']+=1
    item={'id':uid,'kind':kind,'name':str(name or meta[0])[:60], 'x':float(x if x is not None else -380+(uid-1)%5*190), 'y':float(y if y is not None else -105+((uid-1)//5)%3*160),
          'capacity':float(capacity if capacity is not None else meta[1]),'tare':float(meta[2]),'volume':0.0,'mass':0.0,'temperature':25.0,'components':{},'solids':{},'indicators':{},'gas':{},'settings':{'wavelength':550,'path':1,'power':250}}
    if meta[3] and not 0.1<=item['capacity']<=5000:raise ValueError('Container capacity must be 0.1–5000 mL')
    state['equipment'].append(item);return item


def vessel(state,identifier):
    obj=next((e for e in state['equipment'] if str(e['id'])==str(identifier)),None)
    if obj is None:raise ValueError('Choose equipment on the bench')
    if not EQUIPMENT[obj['kind']][3]:raise ValueError('Choose a vessel that can hold a sample')
    return obj


def get_equipment(state,identifier):
    obj=next((e for e in state['equipment'] if str(e['id'])==str(identifier)),None)
    if obj is None:raise ValueError('Choose an instrument on the bench')
    return obj


def reagents(state):
    result={item['id']:item for item in STOCKS}
    for custom in state.get('custom',[]):
        result[custom['id']]=stock(custom['id'],custom['name'],custom['formula'],'Custom chemicals',custom['mass'],{custom['id']:1},custom['concentration'],custom['density'])
    return result


def family_distribution(family,h):
    pka=FAMILIES[family][1]
    terms=[1.0]
    for pk in pka:terms.append(terms[-1]*10**(-pk)/h)
    total=sum(terms)
    return [t/total for t in terms]


def solve_ph(components,volume):
    if volume<=1e-10:return None
    litre=volume/1000
    fixed=sum(IONS[key][0]*amount/litre for key,amount in components.items() if key in IONS)
    families=[(key,amount/litre) for key,amount in components.items() if key in FAMILIES and amount>1e-15]
    def charge(ph):
        h=10**(-ph);q=h-KW/h+fixed
        for key,c in families:
            z=FAMILIES[key][2];q+=c*sum((z-i)*part for i,part in enumerate(family_distribution(key,h)))
        return q
    lo,hi=-4.0,18.0
    for _ in range(70):
        mid=(lo+hi)/2
        if charge(mid)>0:lo=mid
        else:hi=mid
    return (lo+hi)/2


def activities(components,volume):
    ph=solve_ph(components,volume)
    if ph is None:return {},None
    h=10**(-ph);litre=volume/1000
    result={key:amount/litre for key,amount in components.items() if key in IONS}
    result['H+']=h;result['OH-']=KW/h
    if 'carbonate' in components:
        a=family_distribution('carbonate',h);result['CO3--']=components['carbonate']/litre*a[2];result['CO2(aq)']=components['carbonate']/litre*a[0]
    if 'sulfate' in components:result['SO4--']=components['sulfate']/litre*family_distribution('sulfate',h)[1]
    return result,ph


def equilibrate(obj):
    if obj['volume']<=1e-10:return
    # Alternate the coupled solubility equilibria, including dissolution after dilution.
    for _ in range(4):
        changed=False
        for key,solid in SOLIDS.items():
            present=obj['solids'].get(key,0);consume=solid['consume'];current=obj['components'];upper=min(current.get(k,0)/v for k,v in consume.items());lower=-present
            if upper<1e-14 and present<1e-14:continue
            def excess(extent):
                candidate=dict(current)
                for compound,ratio in consume.items():candidate[compound]=max(0,candidate.get(compound,0)-ratio*extent)
                act,_=activities(candidate,obj['volume']);product=1.0
                for ion,ratio in solid['activities'].items():product*=act.get(ion,0)**ratio
                return product-solid['ksp']
            if excess(lower)<=0:extent=lower
            elif excess(upper)>=0:extent=upper
            else:
                lo,hi=lower,upper
                for _ in range(42):
                    mid=(lo+hi)/2
                    if excess(mid)>0:lo=mid
                    else:hi=mid
                extent=(lo+hi)/2
            if abs(extent)<1e-13:continue
            for compound,ratio in consume.items():current[compound]=max(0,current.get(compound,0)-ratio*extent)
            obj['solids'][key]=max(0,present+extent);changed=True
        if not changed:break
    obj['components']=clean_amounts(obj['components']);obj['solids']=clean_amounts(obj['solids'])


def color_mix(colors):
    if not colors:return '#a8d2e2'
    # Qualitative displayed color, independent of quantitative spectral absorbance.
    optical=[0.,0.,0.]
    for color,weight in colors:
        for i in range(3):optical[i]+=weight*(1-int(color[1+2*i:3+2*i],16)/255)
    return '#'+''.join(f'{round(255*math.exp(-x)):02x}' for x in optical)


def indicator_color(kind,ph):
    if kind=='phenolphthalein':return '#f18dc4' if ph>=8.3 else '#e5f0f4'
    if kind=='bromothymol':return '#f0ce46' if ph<6 else '#71c887' if ph<7.6 else '#428ade'
    if kind=='methyl_orange':return '#f07b58' if ph<3.1 else '#efaa50' if ph<4.4 else '#ecc84e'
    return '#ea6456' if ph<3 else '#eaa052' if ph<5 else '#e5d761' if ph<6.5 else '#76c486' if ph<7.5 else '#60aace' if ph<10 else '#9d82da'


def spectral_components(obj,state):
    result=[]
    for key,amount in obj['components'].items():
        if key in NEUTRALS:
            _,_,peak,width,epsilon,color=NEUTRALS[key]
            if epsilon:result.append((amount,peak,width,epsilon,color))
        if key=='Cu2+':result.append((amount,800,130,12.0,'#4c9bd0'))
        if key=='Fe3+':result.append((amount,420,75,35.0,'#ce9d40'))
        custom=next((c for c in state.get('custom',[]) if c['id']==key),None)
        if custom and custom['epsilon']>0:result.append((amount,custom['peak'],custom['bandwidth'],custom['epsilon'],custom['color']))
    return result


def absorbance(obj,state,wavelength,path):
    if obj['volume']<=1e-10:return 0
    return sum(amount/(obj['volume']/1000)*epsilon*math.exp(-.5*((wavelength-peak)/width)**2)*path for amount,peak,width,epsilon,_ in spectral_components(obj,state))


def solid_mass(obj):return sum(SOLIDS[k]['mass']*amount for k,amount in obj['solids'].items() if k in SOLIDS)


def estimated_solute_mass(obj,state=None):
    custom={c['id']:c['mass'] for c in (state or {}).get('custom',[])}
    return solid_mass(obj)+sum(amount*(IONS[key][1] if key in IONS else FAMILIES[key][3] if key in FAMILIES else NEUTRALS[key][1] if key in NEUTRALS else custom.get(key,0)) for key,amount in obj['components'].items())


def measure(obj,state):
    volume=obj['volume'];act,ph=activities(obj['components'],volume);ions=[];conductivity=0.;ionic_strength=0.
    if ph is not None:
        litre=volume/1000
        for key,amount in obj['components'].items():
            c=amount/litre
            if key in IONS:
                z,_,lam=IONS[key];conductivity+=c*lam;ionic_strength+=.5*c*z*z;ions.append({'name':key,'moles':amount,'concentration':c})
            elif key in FAMILIES:
                name,_,z,_,lams=FAMILIES[key];frac=family_distribution(key,10**(-ph));conductivity+=c*sum(f*l for f,l in zip(frac,lams));ionic_strength+=.5*c*sum(f*(z-i)**2 for i,f in enumerate(frac));ions.append({'name':name,'moles':amount,'concentration':c})
            else:ions.append({'name':NEUTRALS.get(key,(next((c['name'] for c in state.get('custom',[]) if c['id']==key),key),))[0],'moles':amount,'concentration':c})
        conductivity+=act['H+']*349.6+act['OH-']*198.5;ionic_strength+=.5*(act['H+']+act['OH-'])
    else:
        ions=[{'name':key,'moles':amount,'concentration':None} for key,amount in obj['components'].items()]
    colors=[]
    if ph is not None:
        for amount,_,_,epsilon,color in spectral_components(obj,state):colors.append((color,min(5,amount/(volume/1000)*epsilon*.6)))
        if obj['indicators']:
            kind=list(obj['indicators'])[-1];colors.append((indicator_color(kind,ph),1.5))
    gas=sum(obj['gas'].values());gas_volume=gas*R*(obj['temperature']+273.15)/101.325*1000
    residue=max(0,obj['mass']-solid_mass(obj)) if volume<=1e-10 else 0
    solids=[{'id':k,'name':SOLIDS[k]['name'],'moles':a,'mass':SOLIDS[k]['mass']*a,'color':SOLIDS[k]['color']} for k,a in obj['solids'].items() if k in SOLIDS]
    if residue>1e-8:solids.append({'id':'dry-residue','name':'Dry model residue','moles':None,'mass':residue,'color':'#d9d7c9'})
    return {'id':obj['id'],'volume':volume,'mass':obj['mass'],'gross_mass':obj['mass']+obj['tare'],'temperature':obj['temperature'],'ph':ph,
            'conductivity':conductivity if ph is not None else None,'ionic_strength':ionic_strength if ph is not None else None,'solutes':ions,
            'solid_mass':solid_mass(obj)+residue,'solids':solids,
            'gas_moles':gas,'gas_volume':gas_volume,'color':color_mix(colors),'absorbance':absorbance(obj,state,obj.get('settings',{}).get('wavelength',550),obj.get('settings',{}).get('path',1))}


def add_stock_to(obj,stock,volume=0,concentration=0,grams=0):
    if volume<0 or grams<0:raise ValueError('Amount cannot be negative')
    if volume and obj['volume']+volume>obj['capacity']+1e-9:raise ValueError('The sample would exceed the vessel capacity')
    if grams and not stock['solid']:raise ValueError('This reagent is supplied as a solution')
    before_ph=solve_ph(obj['components'],obj['volume']);before_volume=obj['volume']
    moles=volume/1000*concentration+grams/stock['molar_mass'];mass=max(volume*stock['density']+grams,moles*stock['molar_mass'])
    add_amounts(obj['components'],stock['components'],moles)
    if obj['mass']+mass:obj['temperature']=(obj['temperature']*obj['mass']+25*mass)/(obj['mass']+mass)
    obj['volume']+=volume;obj['mass']+=mass
    # Approximate strong acid/base neutralization heat using the pre-mix excess equivalents.
    if before_ph is not None and volume>0 and stock['id'] in ('hcl','hno3','naoh','koh'):
        h=10**(-before_ph);free_acid=max(0,h-KW/h)*before_volume/1000;free_base=max(0,KW/h-h)*before_volume/1000
        reacted=min(moles,free_base if stock['id'] in ('hcl','hno3') else free_acid);obj['temperature']+=57300*reacted/max(1,obj['mass']*4.184)
    equilibrate(obj)


def transfer(source,target,volume,include_solid=False):
    if source['id']==target['id']:raise ValueError('Source and destination must be different')
    if volume<=0 or volume>source['volume']+1e-9:raise ValueError('The source does not contain that volume')
    if target['volume']+volume>target['capacity']+1e-9:raise ValueError('The destination would overflow')
    fraction=min(1,volume/source['volume']);source_ph=solve_ph(source['components'],source['volume']);target_ph=solve_ph(target['components'],target['volume'])
    neutralized=0.
    if source_ph is not None and target_ph is not None:
        ha,hb=10**(-source_ph),10**(-target_ph);sa=(ha-KW/ha)*volume/1000;tb=(hb-KW/hb)*target['volume']/1000
        if sa*tb<0:neutralized=min(abs(sa),abs(tb))
    solids_before=solid_mass(source);mass=max(0,source['mass']-solids_before)*fraction+(solids_before*fraction if include_solid else 0)
    for prop in ['components','indicators']+(['solids'] if include_solid else []):
        moved={k:v*fraction for k,v in source[prop].items()};add_amounts(target[prop],moved);add_amounts(source[prop],moved,-1);source[prop]=clean_amounts(source[prop])
    target_mass=target['mass']+mass
    if target_mass>0:target['temperature']=(target['temperature']*target['mass']+source['temperature']*mass+57300*neutralized/4.184)/target_mass
    source['volume']=max(0,source['volume']-volume);source['mass']=max(0,source['mass']-mass);target['volume']+=volume;target['mass']=target_mass
    equilibrate(source);equilibrate(target)


def heat(obj,power,duration,ambient=25,state=None):
    if obj['mass']<1e-6:raise ValueError('Add a sample before heating')
    capacity=max(1,obj['mass']*4.184);loss=0.45;target_temp=ambient+power/loss
    temp=target_temp+(obj['temperature']-target_temp)*math.exp(-loss*duration/capacity)
    evaporated=0
    if temp>100 and obj['volume']>0:
        available_energy=max(0,(temp-100)*capacity);solvent_mass=max(0,obj['mass']-estimated_solute_mass(obj,state));evaporated=min(obj['volume'],solvent_mass,available_energy/2257)
        obj['volume']-=evaporated;obj['mass']=max(0,obj['mass']-evaporated);temp=100
        if solvent_mass-evaporated<1e-8:obj['volume']=0
    obj['temperature']=min(350,max(-50,temp));equilibrate(obj);return evaporated


def degas(source,target=None):
    if source['volume']<=0:raise ValueError('Add an aqueous sample')
    collected=0.0;initial=source['components'].get('carbonate',0)
    if initial<=0:return 0
    # CO2(aq) is neutral; removing it changes total carbonate and allows pH to re-equilibrate.
    for _ in range(12):
        ph=solve_ph(source['components'],source['volume']);fraction=family_distribution('carbonate',10**(-ph))[0];amount=source['components'].get('carbonate',0)*fraction*.8
        if amount<1e-10:break
        source['components']['carbonate']-=amount;collected+=amount
    source['mass']=max(0,source['mass']-44.01*collected);source['components']=clean_amounts(source['components']);equilibrate(source)
    if target:
        target['gas']['CO2']=target['gas'].get('CO2',0)+collected;target['temperature']=source['temperature']
    else:source['gas']['CO2']=source['gas'].get('CO2',0)+collected
    return collected


def log(state,message,measurement=None):
    entry={'time':round(state['time'],3),'text':message};state['log'].append(entry);state['log']=state['log'][-300:]
    if measurement:
        state['measurements'].append(measurement);state['measurements']=state['measurements'][-500:]


def create_state(preset='blank'):
    state={'version':1,'next_id':1,'time':0.,'equipment':[],'custom':[],'reactions':[],'log':[],'measurements':[],'titration':[],'preset':preset,'titrant_volume':0.}
    if preset=='empty':
        pass
    elif preset=='blank':
        new_equipment(state,'beaker','Beaker',x=-225,y=35);new_equipment(state,'flask','Erlenmeyer flask',x=25,y=35);new_equipment(state,'ph_meter',x=275,y=40)
    elif preset in ('acid_base','weak_acid'):
        acid=new_equipment(state,'flask','Acid sample',x=-100,y=85);titrant=new_equipment(state,'burette','NaOH titrant',x=-100,y=-120);new_equipment(state,'ph_meter',x=280,y=40);new_equipment(state,'stirrer',x=110,y=150)
        add_stock_to(acid,STOCK_BY_ID['hcl' if preset=='acid_base' else 'acetic'],25,.1);add_stock_to(titrant,STOCK_BY_ID['naoh'],50,.1);acid['indicators']['phenolphthalein']=1e-7
        state['titration']=[[0,solve_ph(acid['components'],acid['volume'])]]
    elif preset=='buffer':
        sample=new_equipment(state,'beaker','Acetate buffer',x=-170,y=45);acid=new_equipment(state,'pipette','Acid aliquot',x=50,y=-85);base=new_equipment(state,'pipette','Base aliquot',x=160,y=-85);new_equipment(state,'ph_meter',x=300,y=70)
        add_stock_to(sample,STOCK_BY_ID['acetic'],50,.1);add_stock_to(sample,STOCK_BY_ID['naac'],50,.1);add_stock_to(acid,STOCK_BY_ID['hcl'],10,.1);add_stock_to(base,STOCK_BY_ID['naoh'],10,.1)
    elif preset in ('precipitation','gravimetric'):
        a=new_equipment(state,'beaker','Metal salt',x=-290,y=40);b=new_equipment(state,'beaker','Anion solution',x=-95,y=40);c=new_equipment(state,'flask','Collection flask',x=120,y=75);new_equipment(state,'funnel',x=120,y=-100);new_equipment(state,'balance',x=350,y=75)
        add_stock_to(a,STOCK_BY_ID['agno3' if preset=='precipitation' else 'bacl2'],50,.05);add_stock_to(b,STOCK_BY_ID['nacl' if preset=='precipitation' else 'na2so4'],50,.05)
    elif preset=='gas':
        a=new_equipment(state,'flask','Carbonate sample',x=-190,y=50);b=new_equipment(state,'cylinder','Acid solution',x=20,y=40);new_equipment(state,'gas_syringe','CO₂ syringe',capacity=250,x=280,y=-35);new_equipment(state,'ph_meter',x=280,y=110)
        add_stock_to(a,STOCK_BY_ID['nahco3'],50,.1);add_stock_to(b,STOCK_BY_ID['hcl'],50,.2)
    elif preset=='calorimetry':
        a=new_equipment(state,'calorimeter','Acid in calorimeter',x=-140,y=40);b=new_equipment(state,'cylinder','Base solution',x=70,y=30);new_equipment(state,'thermometer',x=285,y=40)
        add_stock_to(a,STOCK_BY_ID['hcl'],50,.5);add_stock_to(b,STOCK_BY_ID['naoh'],50,.5)
    elif preset in ('dilution','spectroscopy'):
        a=new_equipment(state,'beaker','Stock solution',x=-340,y=35);b=new_equipment(state,'pipette','Transfer pipette',x=-130,y=-50);c=new_equipment(state,'volumetric','Dilution flask',x=50,y=45);new_equipment(state,'wash_bottle','Distilled water',x=270,y=-80)
        add_stock_to(a,STOCK_BY_ID['blue_dye' if preset=='spectroscopy' else 'nacl'],100,.00005 if preset=='spectroscopy' else .1);water=state['equipment'][-1];add_stock_to(water,STOCK_BY_ID['water'],300,0)
        if preset=='spectroscopy':new_equipment(state,'cuvette',x=210,y=90);new_equipment(state,'spectrometer',x=370,y=100)
        else:new_equipment(state,'conductivity',x=300,y=90)
    elif preset=='conductivity':
        a=new_equipment(state,'beaker','Salt solution',x=-250,y=60);b=new_equipment(state,'beaker','Sugar solution',x=0,y=60);new_equipment(state,'conductivity',x=270,y=60);add_stock_to(a,STOCK_BY_ID['nacl'],100,.1);add_stock_to(b,STOCK_BY_ID['sucrose'],100,.1)
    elif preset=='evaporation':
        a=new_equipment(state,'dish','Salt solution',x=-170,y=0);new_equipment(state,'hotplate',x=-170,y=115);new_equipment(state,'thermometer',x=90,y=10);new_equipment(state,'balance',x=305,y=100);add_stock_to(a,STOCK_BY_ID['nacl'],50,.3)
    elif preset=='galvanic':
        zinc=new_equipment(state,'beaker','Zinc half-cell',x=-230,y=90);copper=new_equipment(state,'beaker','Copper half-cell',x=230,y=90)
        new_equipment(state,'zinc_electrode',x=-230,y=-70);new_equipment(state,'copper_electrode',x=230,y=-70)
        new_equipment(state,'salt_bridge',x=0,y=95);new_equipment(state,'voltmeter',x=0,y=-120)
        add_stock_to(zinc,STOCK_BY_ID['zncl2'],100,.1);add_stock_to(copper,STOCK_BY_ID['cuso4'],100,.1)
    else:raise ValueError('Unknown setup')
    log(state,'Laboratory prepared');return state


STOCK_BY_ID={stock['id']:stock for stock in STOCKS}


def action(data):
    op=data.get('action','inspect');state=copy.deepcopy(data.get('state') or create_state())
    if op=='preset':state=create_state(data.get('preset','blank'));return result(state)
    if state.get('version')!=1 or not isinstance(state.get('equipment'),list) or len(state['equipment'])>60:raise ValueError('Invalid laboratory project')
    if op=='inspect':return result(state)
    if op=='add_equipment':
        e=new_equipment(state,data['kind'],data.get('name'),data.get('capacity'),data.get('x'),data.get('y'));log(state,f"Added {e['name']}")
    elif op=='remove_equipment':
        e=get_equipment(state,data['id']);state['equipment']=[item for item in state['equipment'] if item['id']!=e['id']];log(state,f"Removed {e['name']}")
    elif op=='edit':
        e=get_equipment(state,data['id']);e['name']=str(data.get('name',e['name']))[:60] or e['name'];e['x']=val(data,'x',e['x'],-2000,2000);e['y']=val(data,'y',e['y'],-2000,2000)
        if EQUIPMENT[e['kind']][3]:e['capacity']=val(data,'capacity',e['capacity'],max(.1,e['volume']),5000)
        e['tare']=val(data,'tare',e['tare'],0,10000)
        if 'wavelength' in data:e['settings']['wavelength']=val(data,'wavelength',550,380,850)
        if 'path' in data:e['settings']['path']=val(data,'path',1,.01,20)
        log(state,f"Adjusted {e['name']}")
    elif op=='add_reagent':
        obj=vessel(state,data['target']);stock=reagents(state).get(data.get('stock'))
        if not stock:raise ValueError('Select a chemical')
        volume=val(data,'volume',0,0,5000);concentration=val(data,'concentration',stock['default'],0,10);grams=val(data,'grams',0,0,1000)
        if not volume and not grams:raise ValueError('Enter a solution volume or solid mass')
        add_stock_to(obj,stock,volume,concentration,grams);log(state,f"Added {volume:g} mL {concentration:g} M {stock['name']}" if volume else f"Added {grams:g} g {stock['name']}")
    elif op in ('transfer','filter','titrate'):
        source=vessel(state,data['source']);target=vessel(state,data['target']);volume=val(data,'volume',1,.0001,5000)
        if source['kind']=='gas_syringe' or target['kind']=='gas_syringe':raise ValueError('Use a gas-collection action with a gas syringe')
        if op=='filter' and not any(e['kind']=='funnel' for e in state['equipment']):raise ValueError('Add a filter funnel to the bench first')
        if op=='titrate' and source['kind'] not in ('burette','pipette'):raise ValueError('Load the titrant into a burette or pipette first')
        count=int(val(data,'count',1,1,250)) if op=='titrate' else 1
        if source['volume']+1e-9<volume*count or target['volume']+volume*count>target['capacity']+1e-9:raise ValueError('Transfer exceeds the available liquid or destination capacity')
        for _ in range(count):
            if (op=='titrate' or source['kind']=='burette') and not state['titration']:
                state['titration']=[[0,solve_ph(target['components'],target['volume'])]]
            transfer(source,target,volume,bool(data.get('include_solid')) and op=='transfer');state['time']+=.2
            if op=='titrate' or source['kind']=='burette':
                state['titrant_volume']+=volume;state['titration'].append([state['titrant_volume'],solve_ph(target['components'],target['volume'])])
        log(state,f"{'Filtered' if op=='filter' else 'Transferred'} {volume*count:g} mL from {source['name']} to {target['name']}")
    elif op=='indicator':
        obj=vessel(state,data['target']);kind=data.get('indicator')
        if kind not in INDICATORS:raise ValueError('Choose an indicator')
        obj['indicators'][kind]=obj['indicators'].get(kind,0)+1e-7;log(state,f"Added {INDICATORS[kind]} to {obj['name']}")
    elif op in ('heat','wait'):
        obj=vessel(state,data['target']);duration=val(data,'duration',60,.1,3600);power=val(data,'power',250,0,1500) if op=='heat' else 0
        if op=='heat' and not any(e['kind']=='hotplate' for e in state['equipment']):raise ValueError('Add a hot plate to the bench first')
        evaporated=heat(obj,power,duration,state=state);state['time']+=duration;log(state,f"{obj['name']} at {obj['temperature']:.2f} °C after {duration:g} s"+(f"; {evaporated:.3f} mL evaporated" if evaporated else ''))
    elif op=='stir':
        obj=vessel(state,data['target']);duration=val(data,'duration',10,.1,3600);equilibrate(obj);state['time']+=duration;log(state,f"Stirred {obj['name']} for {duration:g} s")
    elif op=='collect_gas':
        obj=vessel(state,data['source']);target=vessel(state,data['target']) if data.get('target') else None
        if not target or target['kind']!='gas_syringe':raise ValueError('Connect a gas syringe to collect the gas')
        amount=degas(obj,target);state['time']+=10;log(state,f"Collected {amount*1000:.4g} mmol CO₂ from {obj['name']}")
        if target and measure(target,state)['gas_volume']>target['capacity']+1e-8:raise ValueError('The gas syringe does not have enough capacity for the evolved gas')
    elif op=='voltage':
        negative=vessel(state,data['negative']);positive=vessel(state,data['positive'])
        meter=get_equipment(state,data['instrument'])
        if meter['kind']!='voltmeter' or not any(e['kind']=='salt_bridge' for e in state['equipment']):raise ValueError('Add a voltmeter and salt bridge')
        if negative['id']==positive['id']:raise ValueError('Select two separate half-cell solutions')
        def potential(sample,identifier):
            electrode=get_equipment(state,identifier)
            metal=electrode['kind'].removesuffix('_electrode')
            if metal not in ELECTRODES:raise ValueError('Choose a metal electrode for each half-cell')
            _,ion,electrons,standard=ELECTRODES[metal]
            if sample['volume']<=0 or sample['components'].get(ion,0)<=0:raise ValueError(f'The half-cell must contain dissolved {ion}')
            concentration=sample['components'][ion]/(sample['volume']/1000)
            return standard+R*(sample['temperature']+273.15)/(electrons*96485.33212)*math.log(concentration)
        if str(data['negative_electrode'])==str(data['positive_electrode']):raise ValueError('Choose two separate electrodes')
        voltage=potential(positive,data['positive_electrode'])-potential(negative,data['negative_electrode'])
        label=f"{positive['name']} − {negative['name']}"
        log(state,f"Open-circuit voltage: {voltage:.5g} V",{'time':state['time'],'sample':label,'instrument':meter['name'],'quantity':'Voltage','value':voltage,'unit':'V'})
    elif op=='measure':
        obj=vessel(state,data['target']);equipment=get_equipment(state,data['instrument']);m=measure(obj,state);kind=equipment['kind']
        units={'ph_meter':('pH',m['ph'],'pH'),'balance':('Mass',m['gross_mass'],'g'),'thermometer':('Temperature',m['temperature'],'°C'),'conductivity':('Conductivity',m['conductivity'],'mS/cm'),'cylinder':('Volume',m['volume'],'mL'),'spectrometer':('Absorbance',absorbance(obj,state,val(data,'wavelength',550,380,850),val(data,'path',1,.01,20)),'AU'),'gas_syringe':('Gas volume',m['gas_volume'],'mL'),'timer':('Elapsed time',state['time'],'s')}
        if kind not in units:raise ValueError('The selected equipment is not a measuring instrument')
        label,value,unit=units[kind]
        if value is None:raise ValueError('The sample has no aqueous liquid to measure')
        log(state,f"{label} of {obj['name']}: {value:.5g} {unit}",{'time':state['time'],'sample':obj['name'],'instrument':equipment['name'],'quantity':label,'value':value,'unit':unit})
    elif op=='clear':
        obj=vessel(state,data['target']);obj.update(volume=0.,mass=0.,temperature=25.,components={},solids={},indicators={},gas={});log(state,f"Emptied {obj['name']}")
    elif op=='add_custom':
        if len(state['custom'])>=30:raise ValueError('Maximum of 30 custom chemicals')
        name=str(data.get('name','')).strip()[:60];formula=str(data.get('formula','')).strip()[:60]
        if not name or not formula:raise ValueError('Enter a chemical name and formula')
        ident='custom_'+str(state['next_id']);state['next_id']+=1;color=str(data.get('color','#7bc7dc'))
        if not re.fullmatch(r'#[0-9a-fA-F]{6}',color):raise ValueError('Choose a valid color')
        state['custom'].append({'id':ident,'name':name,'formula':formula,'mass':val(data,'mass',100,.1,10000),'concentration':val(data,'concentration',.1,0,10),'density':val(data,'density',1,.1,10),'epsilon':val(data,'epsilon',0,0,1e6),'peak':val(data,'peak',550,380,850),'bandwidth':val(data,'bandwidth',40,1,300),'color':color});log(state,f"Defined custom reagent {name}")
    elif op=='custom_reaction':
        obj=vessel(state,data['target']);reactants=data.get('reactants',{});products=data.get('products',{});species={c['id']:c for c in state['custom']}
        if not reactants or not products or len(reactants)>6 or len(products)>6 or not set(reactants|products)<=set(species):raise ValueError('Define custom neutral reactants and products first')
        reactants={k:val({'coef':v},'coef',1,.001,100) for k,v in reactants.items()};products={k:val({'coef':v},'coef',1,.001,100) for k,v in products.items()}
        mass_in=sum(species[k]['mass']*v for k,v in reactants.items());mass_out=sum(species[k]['mass']*v for k,v in products.items())
        if abs(mass_in-mass_out)>max(.02,mass_in*.001):raise ValueError('The custom reaction must conserve molar mass; check the coefficients and molar masses')
        extent=min(obj['components'].get(k,0)/v for k,v in reactants.items())*val(data,'conversion',1,0,1)
        if extent<=0:raise ValueError('The sample contains no available reactants')
        add_amounts(obj['components'],reactants,-extent);add_amounts(obj['components'],products,extent);obj['components']=clean_amounts(obj['components']);enthalpy=val(data,'heat',0,-1000,1000);obj['temperature']-=enthalpy*1000*extent/max(1,obj['mass']*4.184);log(state,f"Custom reaction consumed {extent:.4g} mol reaction extent")
        rule={'reactants':reactants,'products':products,'heat':enthalpy,'conversion':val(data,'conversion',1,0,1)}
        rule['name']=str(data.get('name') or ' + '.join(species[k]['name'] for k in reactants)+' → '+' + '.join(species[k]['name'] for k in products))[:100]
        if rule not in state['reactions'] and len(state['reactions'])<30:state['reactions'].append(rule)
    else:raise ValueError('Unknown laboratory operation')
    return result(state)


def result(state):
    return {'state':state, 'samples':[measure(e,state) for e in state['equipment'] if EQUIPMENT[e['kind']][3]],
            'reagents':list(reagents(state).values())}


def spectrum(data):
    state=data['state'];obj=vessel(state,data['target']);path=val(data,'path',1,.01,20)
    return {'samples':[[w,absorbance(obj,state,w,path)] for w in range(380,851,2)]}
