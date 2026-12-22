"""Shared numerical model adapters used by the desktop and browser runtimes."""

import ast
import math
import operator


def number(data, key, default, minimum, maximum):
    value = float(data.get(key, default))
    if not math.isfinite(value) or not minimum <= value <= maximum:
        raise ValueError(f"{key} must be between {minimum} and {maximum}")
    return value


def optics(data, execute):
    lines = ["OPTICS", f"ENV {number(data, 'ambient', 1.000293, 1, 2.5)} {int(number(data, 'bounces', 16, 1, 64))}"]
    surfaces = data.get("surfaces", [])
    rays = data.get("rays", [])
    if len(surfaces) > 80 or len(rays) > 400:
        raise ValueError("Maximum of 80 objects and 400 emitted rays per simulation")
    for surface in surfaces:
        mode = int(number(surface, "mode", 0, 0, 7))
        index = number(surface, "index", 1.5, 1, 5)
        dispersion = number(surface, "dispersion", 0.015, 0, 1)
        loss = number(surface, "loss", 0, 0, 1)
        parameter = number(surface, 'parameter', 0, 0, 2500)
        secondary = number(surface, 'secondary', 1, 0.001, 2500)
        if mode == 3 and parameter > 1:
            raise ValueError('Beam splitter reflectance must be in [0, 1].')
        vertices = surface["vertices"]
        if not (2 if mode >= 3 else 3) <= len(vertices) <= 160:
            raise ValueError("An optical surface needs 2–160 vertices (3 or more for closed shapes).")
        points = []
        for point in vertices:
            points.extend([number({"x": point[0]}, "x", 0, -4000, 4000),
                           number({"y": point[1]}, "y", 0, -4000, 4000)])
        lines.append("SURFACE " + " ".join(map(str, [mode,index,dispersion,loss,parameter,secondary] + points)))
    for ray in rays:
        angle = math.radians(number(ray, "angle", 0, -3600, 3600))
        values = [number(ray, "x", 0, -4000, 4000), number(ray, "y", 0, -4000, 4000),
                  math.cos(angle), math.sin(angle), number(ray, "wavelength", 550, 380, 780),
                  number(ray, "intensity", 1, 0, 1), int(number(ray, "source", 0, 0, 1000000000)),
                  number(ray,'polarization',-1,-1,180)]
        lines.append("RAY " + " ".join(map(str, values)))
    return {"segments": execute("\n".join(lines)), "rays": len(rays)}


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
    rows = execute("MECHANICS\n" + " ".join(map(str, values + [step])))
    return {"samples": rows, "peak": max((row[2] for row in rows), default=0),
            "range": rows[-1][1] if rows else 0, "duration": rows[-1][0] if rows else 0,
            "speed": math.hypot(*rows[-1][3:5]) if rows else 0}


MATH = {name: getattr(math, name) for name in (
    "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sqrt", "exp", "log", "log10",
    "floor", "ceil", "radians", "degrees", "hypot", "sinh", "cosh", "tanh")}
MATH.update(abs=abs, min=min, max=max)
CONSTANTS = {"pi": math.pi, "e": math.e, "tau": math.tau, "c": 299792458, "g": 9.80665,
             "h": 6.62607015e-34, "k_B": 1.380649e-23, "R": 8.314462618}
OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
       ast.Div: operator.truediv, ast.Mod: operator.mod, ast.Pow: operator.pow}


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
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in MATH and not node.keywords:
        return MATH[node.func.id](*(evaluate(arg, variables) for arg in node.args))
    raise ValueError("Unsupported expression or unknown variable")


def expression(source, variables):
    if len(source) > 500:
        raise ValueError("Expression is too long")
    tree = ast.parse(source.strip().replace("^", "**"), mode="eval")
    if sum(1 for _ in ast.walk(tree)) > 120:
        raise ValueError("Expression is too complex")
    value = evaluate(tree, variables)
    if not isinstance(value, (float, int)) or not math.isfinite(value):
        raise ValueError("The expression did not return a finite real number")
    return value


def formula(data):
    variables = dict(CONSTANTS)
    for line in data.get("variables", "").splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        name, separator, value = line.partition("=")
        name = name.strip()
        if not separator or not name.isidentifier() or name in MATH:
            raise ValueError("Use one variable per line, such as v = 20")
        variables[name] = expression(value, variables)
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


