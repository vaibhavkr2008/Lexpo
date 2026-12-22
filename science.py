"""Shared numerical model adapters used by the desktop and browser runtimes."""

import ast
import copy
import math
import operator


def number(data, key, default, minimum, maximum):
    value = float(data.get(key, default))
    if not math.isfinite(value) or not minimum <= value <= maximum:
        raise ValueError(f"{key} must be between {minimum} and {maximum}")
    return value


def optics(data, execute):
    ambient = number(data, 'ambient', 1.000293, 1, 2.5)
    fresnel = int(number(data, 'fresnel', 0, 0, 1))
    min_power = number(data, 'minPower', 1e-5, 1e-10, .01)
    lines = ["OPTICS", f"ENV {ambient} {int(number(data, 'bounces', 16, 1, 64))} {fresnel} {min_power}"]
    field = data.get('field')
    field_result = None
    if field and field.get('enabled'):
        field_result = sample_index_field(field, ambient)
        lines.append('FIELD ' + ' '.join(map(str, [*field_result['bounds'], field_result['nx'],
            field_result['ny'], field_result['step'], *field_result['values']])))
    surfaces = data.get("surfaces", [])
    rays = data.get("rays", [])
    detectors = []
    if len(surfaces) > 80 or len(rays) > 1200:
        raise ValueError("Maximum of 80 surfaces and 1200 emitted rays per simulation")
    for surface_index, surface in enumerate(surfaces, 1):
        mode = int(number(surface, "mode", 0, 0, 13))
        index = number(surface, "index", 1.5, 1, 5)
        dispersion = number(surface, "dispersion", 0.015, 0, 1)
        loss = number(surface, "loss", 0, 0, 1)
        parameter = number(surface, 'parameter', 0, -2000, 2500)
        secondary = number(surface, 'secondary', 1, -360, 2500)
        extra = number(surface, 'extra', 0, 0, 1)
        coating = number(surface, 'coating', 1, 0, 1)
        film_index = number(surface, 'filmIndex', 1.38, 1, 5)
        film_thickness = number(surface, 'filmThickness', 0, 0, 5000)
        if mode in (3, 11) and not 0 <= parameter <= 1:
            raise ValueError('Optical transmission and reflectance must be between 0 and 1.')
        if mode == 4 and (not 380 <= parameter <= 780 or secondary <= 0):
            raise ValueError('Spectral center and bandwidth are invalid.')
        if mode in (5, 12) and not 0 <= parameter <= 180:
            raise ValueError('The polarization axis must be between 0 and 180 degrees.')
        if mode == 7 and not 0 < parameter <= 2500:
            raise ValueError('Grating groove density must be positive.')
        if mode == 8 and (parameter < 0 or parameter+extra > 1 or not -180 <= secondary <= 180):
            raise ValueError('Coupler extraction and leakage must sum to at most 1; deflection must be between −180 and 180 degrees.')
        if mode == 9 and (not 0 <= parameter <= 90 or not 0 <= secondary <= 1):
            raise ValueError('Angular filter cone or stopband transmission is invalid.')
        if mode == 10 and not -180 <= parameter <= 180:
            raise ValueError('Polarization rotation must be between −180 and 180 degrees.')
        if mode == 13 and abs(parameter) < .1:
            raise ValueError('Thin lens focal length must have magnitude at least 0.1 mm.')
        vertices = surface["vertices"]
        if not (2 if mode >= 3 else 3) <= len(vertices) <= 160:
            raise ValueError("An optical surface needs 2–160 vertices (3 or more for closed shapes).")
        points = []
        for point in vertices:
            points.extend([number({"x": point[0]}, "x", 0, -4000, 4000),
                           number({"y": point[1]}, "y", 0, -4000, 4000)])
        lines.append("SURFACE3 " + " ".join(map(str, [mode,index,dispersion,loss,parameter,secondary,extra,coating,film_index,film_thickness] + points)))
        detector = surface.get('detector')
        if mode == 2 and detector:
            detectors.append((surface_index, detector))
    for ray in rays:
        angle = math.radians(number(ray, "angle", 0, -3600, 3600))
        values = [number(ray, "x", 0, -4000, 4000), number(ray, "y", 0, -4000, 4000),
                  math.cos(angle), math.sin(angle), number(ray, "wavelength", 550, 380, 780),
                  number(ray, "intensity", 1, 0, 1), int(number(ray, "source", 0, 0, 1000000000)),
                  number(ray,'polarization',-1,-1,180)]
        lines.append("RAY " + " ".join(map(str, values)))
    rows = execute("\n".join(lines))
    truncated = any(len(row)==1 and row[0]==-1 for row in rows)
    segments = [row for row in rows if len(row)>=7]
    source_power = {}
    for ray in rays:
        source_id = int(number(ray,'source',0,0,1000000000))
        source_power[source_id] = source_power.get(source_id,0)+number(ray,'intensity',1,0,1)
    emitted = sum(source_power.values())
    result = {"segments": [row[:7] for row in segments], "rays": len(rays), "emittedPower": emitted, "truncated": truncated}
    if detectors:
        result['detectors'] = [measure_detector(detector,segments,emitted,index,source_power) for index,detector in detectors]
    if field_result:
        result['field'] = field_result
    return result


def measure_detector(detector, segments, emitted, surface_index=None, source_power=None):
    x = number(detector,'x',0,-4000,4000); y = number(detector,'y',0,-4000,4000)
    angle = math.radians(number(detector,'angle',0,-3600,3600))
    half_width = number(detector,'width',8,.001,800)/2
    half_height = number(detector,'height',200,.001,800)/2
    cosine, sine = math.cos(angle),math.sin(angle)
    margin = math.hypot(half_width,half_height)+.002
    acceptance = number(detector,'acceptance',90,0,90)
    side = detector.get('side','both')
    source_filter = int(number(detector,'sourceFilter',0,0,1000000000))
    if source_filter and source_power is not None:
        emitted = source_power.get(source_filter,0)
    if side not in ('both','front','back'):
        raise ValueError('Detector side must be both, front or back.')
    hits = []
    angles = []
    sources = {}
    for ray in segments:
        if surface_index is not None and len(ray)>=8 and ray[7]!=surface_index:continue
        if source_filter and int(ray[6])!=source_filter:continue
        dx,dy=ray[2]-x,ray[3]-y
        if abs(dx)>margin or abs(dy)>margin:continue
        u=dx*cosine+dy*sine;v=-dx*sine+dy*cosine
        if abs(u)<=half_width+.001 and abs(v)<=half_height+.001:
            if abs(abs(u)-half_width)<.002 or abs(abs(v)-half_height)<.002:
                vx,vy=ray[2]-ray[0],ray[3]-ray[1]
                normal=vx*cosine+vy*sine; tangent=-vx*sine+vy*cosine
                if side=='front' and normal<=0 or side=='back' and normal>=0:continue
                incidence=math.degrees(math.atan2(tangent,abs(normal)))
                if abs(incidence)>acceptance+1e-8:continue
                hits.append([v,ray[4],ray[5]])
                angles.append([incidence,v,ray[4],ray[5],int(ray[6])])
                sources[int(ray[6])]=sources.get(int(ray[6]),0)+ray[5]
    power=sum(h[2] for h in hits)
    centroid=sum(h[0]*h[2] for h in hits)/power if power else 0
    rms=math.sqrt(sum((h[0]-centroid)**2*h[2] for h in hits)/power) if power else 0
    mean_angle=sum(h[0]*h[3] for h in angles)/power if power else 0
    angle_rms=math.sqrt(sum((h[0]-mean_angle)**2*h[3] for h in angles)/power) if power else 0
    return {'id':detector['id'],'hits':hits,'angles':angles,'sources':sources,'power':power,'fraction':power/emitted if emitted else 0,'centroid':centroid,'rms':rms,'meanAngle':mean_angle,'angleRms':angle_rms}


def mechanics(data, execute):
    parameters = [
        ("speed", 25, 0, 300), ("angle", 45, -90, 90), ("height", 2, 0, 300),
        ("mass", 0.5, 0.01, 10000), ("gravity", 9.80665, 0, 100),
        ("density", 1.225, 0, 30), ("drag", 0.47, 0, 3), ("area", 0.012, 0, 10),
        ("wind", 0, -100, 100), ("duration", 12, 0.1, 60), ("restitution", 0.2, 0, 1),
    ]
    values = [number(data, *spec) for spec in parameters]
    # Constrain the step for strong quadratic drag as well as ordinary ballistic motion.
    speed, _, _, mass, _, density, drag, area, wind, _, _ = values
    strength = 0.5 * density * drag * area / mass * (speed + abs(wind))
    step = min(0.005, 0.2 / max(strength, 1e-9))
    if values[9] / step > 400000:
        raise ValueError("Drag is too stiff for this duration; increase mass or reduce area, speed, or density.")
    laws = data.get('laws', {})
    rows = integrate_custom_motion(values, laws, data.get('variables', ''), step) if laws.get('ax') or laws.get('ay') else execute("MECHANICS\n" + " ".join(map(str, values + [step])))
    return {"samples": rows, "peak": max((row[2] for row in rows), default=0),
            "range": rows[-1][1] if rows else 0, "duration": rows[-1][0] if rows else 0,
            "speed": math.hypot(*rows[-1][3:5]) if rows else 0}


MATH = {name: getattr(math, name) for name in (
    "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sqrt", "exp", "log", "log10",
    "floor", "ceil", "radians", "degrees", "hypot", "sinh", "cosh", "tanh", "erf", "erfc")}
MATH.update(abs=abs, min=min, max=max, clamp=lambda x, low, high: max(low, min(high, x)),
            sign=lambda x: (x>0)-(x<0), step=lambda x: float(x>=0), sinc=lambda x: math.sin(x)/x if x else 1.0)
CONSTANTS = {"pi": math.pi, "e": math.e, "tau": math.tau, "c": 299792458, "g": 9.80665,
             "h": 6.62607015e-34, "k_B": 1.380649e-23, "R": 8.314462618}
OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
       ast.Div: operator.truediv, ast.Mod: operator.mod, ast.Pow: operator.pow}
COMPARE = {ast.Lt:operator.lt,ast.LtE:operator.le,ast.Gt:operator.gt,ast.GtE:operator.ge,ast.Eq:operator.eq,ast.NotEq:operator.ne}


def evaluate(node, variables):
    if isinstance(node, ast.Expression):
        return evaluate(node.body, variables)
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return float(node.value)
    if isinstance(node, ast.Name) and node.id in variables:
        return variables[node.id]
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        value = evaluate(node.operand, variables)
        return -value if isinstance(node.op, ast.USub) else value
    if isinstance(node, ast.BinOp) and type(node.op) in OPS:
        left, right = evaluate(node.left, variables), evaluate(node.right, variables)
        if isinstance(node.op, ast.Pow) and abs(right) > 1000:
            raise ValueError("Exponent is out of range")
        return OPS[type(node.op)](left, right)
    if isinstance(node,ast.Compare) and all(type(op) in COMPARE for op in node.ops):
        left=evaluate(node.left,variables)
        for op,other in zip(node.ops,node.comparators):
            right=evaluate(other,variables)
            if not COMPARE[type(op)](left,right):return False
            left=right
        return True
    if isinstance(node,ast.IfExp):
        return evaluate(node.body if evaluate(node.test,variables) else node.orelse,variables)
    if isinstance(node,ast.BoolOp):
        if isinstance(node.op,ast.And):return all(evaluate(part,variables) for part in node.values)
        if isinstance(node.op,ast.Or):return any(evaluate(part,variables) for part in node.values)
    if isinstance(node,ast.UnaryOp) and isinstance(node.op,ast.Not):return not evaluate(node.operand,variables)
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in MATH and not node.keywords:
        return MATH[node.func.id](*(evaluate(arg, variables) for arg in node.args))
    raise ValueError("Unsupported expression or unknown variable")


def parse_expression(source):
    if len(source) > 500:
        raise ValueError("Expression is too long")
    tree = ast.parse(source.strip().replace("^", "**"), mode="eval")
    if sum(1 for _ in ast.walk(tree)) > 120:
        raise ValueError("Expression is too complex")
    return tree


def finite_evaluate(tree, variables):
    value = evaluate(tree, variables)
    if not isinstance(value, (float, int)) or not math.isfinite(value):
        raise ValueError("The expression did not return a finite real number")
    return float(value)


def expression(source, variables):
    return finite_evaluate(parse_expression(source), variables)


def variable_scope(source='', initial=None):
    variables = dict(CONSTANTS)
    variables.update(initial or {})
    if len(source) > 4000:
        raise ValueError('Variable definitions are too long')
    for line in source.splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        name, separator, value = line.partition('=')
        name = name.strip()
        if not separator or not name.isidentifier() or name in MATH:
            raise ValueError('Use one variable per line, such as k = 20')
        variables[name] = expression(value, variables)
    return variables


def formula(data):
    variables = variable_scope(data.get('variables', ''))
    source = str(data.get("expression", "x"))
    variable = str(data.get("variable", "x"))
    if not variable.isidentifier() or variable in MATH:
        raise ValueError("Invalid plot variable")
    start = number(data, "start", 0, -1e9, 1e9)
    end = number(data, "end", 10, -1e9, 1e9)
    if end <= start:
        raise ValueError("Graph end must exceed start")
    at = number(data, "at", 1, -1e9, 1e9)
    variables[variable] = at
    result = expression(source, variables)
    samples = []
    for i in range(241):
        x = start + (end - start) * i / 240
        variables[variable] = x
        try:
            samples.append([x, expression(source, variables)])
        except (ValueError, ArithmeticError):
            samples.append([x, None])
    return {"result": result, "samples": samples}


def chemistry(data):
    reaction = data.get("reaction", "bimolecular")
    if reaction not in {"bimolecular", "first", "reversible"}:
        raise ValueError("Unknown reaction model")
    a = number(data, "a", 1, 0, 100)
    b = number(data, "b", 1, 0, 100)
    c = number(data, "c", 0, 0, 100)
    rate = number(data, "rate", 0.8, 0, 100)
    reverse = number(data, "reverse", 0.1, 0, 100)
    duration = number(data, "duration", 10, 0.01, 120)
    temperature = number(data, "temperature", 298.15, 100, 2000)
    activation = number(data, "activation", 20, 0, 200) * 1000
    rate *= math.exp(max(-200, min(200, -activation / CONSTANTS["R"] * (1 / temperature - 1 / 298.15))))
    if data.get('rate_law', '').strip():
        return custom_kinetics(data,a,b,c,rate,reverse,temperature,duration,reaction)
    # Implicit limiting or exact reaction steps conserve concentration and stay non-negative.
    def advance(dt, a, b, c):
        if reaction == "first":
            change = a * -math.expm1(-rate * dt)
        elif reaction == "reversible":
            total_rate = rate + reverse
            equilibrium = (a+c) * reverse / total_rate if total_rate else a
            change = (a-equilibrium) * -math.expm1(-total_rate*dt)
        else:
            small, large = min(a, b), max(a, b)
            difference = large-small
            if difference < 1e-10:
                remaining = small / (1 + rate * small * dt)
            else:
                factor = math.exp(-rate * difference * dt)
                remaining = difference * small * factor / (large - small * factor)
            change = small - remaining
            b -= change
        return max(0, a-change), max(0, b), max(0, c+change)
    samples = [[0, a, b, c]]
    dt = duration / 240
    for i in range(1, 241):
        a, b, c = advance(dt, a, b, c)
        samples.append([i*dt, a, b, c])
    return {"samples": samples, "rate": rate, "final": [a, b, c]}


def custom_kinetics(data,a,b,c,rate,reverse,temperature,duration,reaction):
    tree=parse_expression(data['rate_law'])
    scope=variable_scope(data.get('equation_variables',''),{'k':rate,'reverse':reverse,'temperature':temperature})
    scope.update(k=rate,reverse=reverse,temperature=temperature)
    stoich=1 if reaction=='bimolecular' else 0
    def flux(t,extent):
        context={**scope,'t':t,'a':max(0,a-extent),'b':max(0,b-stoich*extent),'c':max(0,c+extent)}
        value=finite_evaluate(tree,context)
        if abs(value)>1e6:raise ValueError('Reaction rate is too large for the numerical solver')
        return value
    # Advance the reaction extent while enforcing the available reagent bounds.
    lower,upper=-c,min(a,b) if stoich else a
    extent=0.0; samples=[[0,a,b,c]]; substeps=max(1,min(30,math.ceil(duration/240/.01)));dt=duration/(240*substeps)
    for sample in range(1,241):
        for sub in range(substeps):
            t=((sample-1)*substeps+sub)*dt
            k1=flux(t,extent);k2=flux(t+dt/2,max(lower,min(upper,extent+dt*k1/2)))
            k3=flux(t+dt/2,max(lower,min(upper,extent+dt*k2/2)));k4=flux(t+dt,max(lower,min(upper,extent+dt*k3)))
            extent=max(lower,min(upper,extent+dt*(k1+2*k2+2*k3+k4)/6))
        samples.append([sample*duration/240,a-extent,b-stoich*extent,c+extent])
    return {'samples':samples,'rate':rate,'final':samples[-1][1:],'custom_law':True}


def numeric_properties(obj):
    return {k: v for k, v in obj.items() if isinstance(v, (float, int)) and not isinstance(v, bool) and k != 'id' and math.isfinite(v)}


def generate_geometry(obj, variables):
    shape = obj.get('shape')
    if not shape or not shape.get('enabled'):
        return None
    env = {**variables, **numeric_properties(obj)}
    w, h = obj['width']/2, obj['height']/2
    env.update(w=w, h=h)
    count = int(number(shape, 'samples', 48, 8, 79))
    first = parse_expression(shape['first'])
    second = parse_expression(shape['second'])
    if obj['kind'] in ('convex', 'concave', 'custom'):
        left, right = [], []
        for i in range(count+1):
            u = -1+2*i/count
            env.update(u=u, y=u*h)
            lx, rx = finite_evaluate(first, env), finite_evaluate(second, env)
            if rx <= lx or abs(lx)>2000 or abs(rx)>2000:
                raise ValueError('Lens profile surfaces must remain ordered and within ±2000 mm')
            left.append([lx,u*h]); right.append([rx,u*h])
        return left + list(reversed(right))
    start = number(shape, 'start', 0, -10000, 10000)
    end = number(shape, 'end', 2*math.pi, -10000, 10000)
    if end <= start:
        raise ValueError('Shape parameter end must exceed start')
    vertices = []
    closed = obj['kind']=='polygon'
    for i in range(count if closed else count+1):
        env['u'] = start + (end-start)*i/count
        x, y = finite_evaluate(first, env), finite_evaluate(second, env)
        if max(abs(x), abs(y)) > 2000:
            raise ValueError('Equation geometry must remain within ±2000 mm')
        vertices.append([x,y])
    return vertices


def resolve_equations(data):
    project = copy.deepcopy(data['project'])
    settings = project.get('equations', {})
    time = number(settings, 'time', 0, 0, 3600)
    scope = variable_scope(settings.get('variables',''), {'t':time})
    scope['t'] = time
    targets = {f'object.{obj["id"]}':obj for obj in project.get('objects', [])}
    for key in ('optics', 'mechanics', 'chemistry', 'math'):
        targets[key] = project.get(key, {})
    exp = project.get('experiments', {})
    if isinstance(exp.get('values'), dict):
        targets['experiment'] = exp['values']
    aliases = {}
    for group, obj in targets.items():
        for key, value in numeric_properties(obj).items():
            aliases[group.replace('.','_')+'_'+key] = value
    originals = {group:numeric_properties(obj) for group,obj in targets.items()}
    bindings = settings.get('bindings', [])
    if len(bindings) > 100:
        raise ValueError('An experiment can contain up to 100 equation bindings')
    resolved = {}
    for binding in bindings:
        if not binding.get('enabled',True): continue
        target = binding['target']; group, _, key = target.rpartition('.')
        obj = targets.get(group)
        if obj is None or key not in originals.get(group, {}):
            continue
        env = {**scope, **aliases, **numeric_properties(obj), 'base': originals[group][key], 't':time}
        try:
            value = expression(binding['expression'], env)
        except (ValueError, ArithmeticError, SyntaxError) as err:
            raise ValueError(f'{target}: {err}') from err
        obj[key] = value
        aliases[group.replace('.','_')+'_'+key] = value
        resolved[target] = value
    for obj in project.get('objects', []):
        if obj.get('shape',{}).get('enabled'):
            obj['generated'] = generate_geometry(obj, {**scope, **aliases})
    return {'project':project, 'values':resolved, 'variables':{k:v for k,v in scope.items() if isinstance(v,(int,float)) and math.isfinite(v)}}


def sample_index_field(field, ambient):
    width = number(field, 'width', 1000, 50, 3000)
    height = number(field, 'height', 600, 50, 3000)
    center_x = number(field, 'x', 0, -1500, 1500)
    center_y = number(field, 'y', 0, -1500, 1500)
    step = number(field, 'step', 5, 1, 25)
    grid = int(number(field, 'grid', 65, 17, 129))
    taper = number(field, 'taper', min(40,min(width,height)/2), 1, min(width,height)/2)
    bounds = [center_x-width/2, center_y-height/2, center_x+width/2, center_y+height/2]
    scope = variable_scope(field.get('variables',''),{'t':number(field,'time',0,0,3600),'ambient':ambient})
    tree = parse_expression(field.get('expression','ambient'))
    samples = []
    for j in range(grid):
        y = bounds[1]+height*j/(grid-1)
        for i in range(grid):
            x = bounds[0]+width*i/(grid-1)
            scope.update(x=x, y=y, u=(x-center_x)/(width/2), v=(y-center_y)/(height/2))
            index = finite_evaluate(tree, scope)
            if not 1 <= index <= 5:
                raise ValueError(f'Refractive index must stay between 1 and 5 (n={index:.4g} at x={x:.1f}, y={y:.1f})')
            edge = min(x-bounds[0],bounds[2]-x,y-bounds[1],bounds[3]-y)
            blend = min(1,max(0,edge/taper)); blend=blend*blend*(3-2*blend)
            samples.append(ambient+(index-ambient)*blend)
    return {'bounds':bounds,'nx':grid,'ny':grid,'step':step,'values':samples,
            'minimum':min(samples),'maximum':max(samples)}


def integrate_custom_motion(values, laws, definitions, step):
    speed, angle, height, mass, gravity, density, drag, area, wind, duration, restitution = values
    trees = [parse_expression(laws[key]) if laws.get(key) else None for key in ('ax','ay')]
    scope = variable_scope(definitions, {'mass':mass,'gravity':gravity,'g':gravity,'density':density,'drag':drag,'area':area,'wind':wind})
    state = [0.0,height,speed*math.cos(math.radians(angle)),speed*math.sin(math.radians(angle))]
    if duration/step > 12000:
        raise ValueError('Custom motion requires too many integration steps; shorten the duration or reduce drag stiffness')
    count = math.ceil(duration/step)
    step = duration/count
    def derivative(t, s):
        x,y,vx,vy = s
        relx = vx-wind; rel = math.hypot(relx,vy); scale=.5*density*drag*area/mass*rel
        default_x,default_y = -scale*relx,-gravity-scale*vy
        context={**scope,'t':t,'x':x,'y':y,'vx':vx,'vy':vy,'speed':math.hypot(vx,vy),'dragx':-scale*relx,'dragy':-scale*vy}
        ax = finite_evaluate(trees[0],context) if trees[0] else default_x
        ay = finite_evaluate(trees[1],context) if trees[1] else default_y
        if max(abs(ax),abs(ay))>1e6: raise ValueError('Custom acceleration is too large for the numerical solver')
        return [vx,vy,ax,ay]
    rows = []
    for i in range(count+1):
        t=i*step
        if i%5==0 or i==count: rows.append([t,*state])
        if i==count: break
        k1=derivative(t,state)
        k2=derivative(t+step/2,[a+step*b/2 for a,b in zip(state,k1)])
        k3=derivative(t+step/2,[a+step*b/2 for a,b in zip(state,k2)])
        k4=derivative(t+step,[a+step*b for a,b in zip(state,k3)])
        state=[s+step*(a+2*b+2*c+d)/6 for s,a,b,c,d in zip(state,k1,k2,k3,k4)]
        if not all(math.isfinite(s) and abs(s)<1e9 for s in state): raise ValueError('Custom motion exceeded its numerical range')
        if state[1]<0:
            state[1]=0
            if state[3]<0: state[3]*=-restitution
            if abs(state[3])<.025:
                state[3]=0;rows.append([t+step,*state]);break
    return rows


