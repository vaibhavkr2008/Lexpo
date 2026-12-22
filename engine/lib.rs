use std::fmt::Write as _;

#[derive(Clone, Copy, Debug)]
struct Vec2 { x: f64, y: f64 }
impl Vec2 {
    fn new(x: f64, y: f64) -> Self { Self { x, y } }
    fn add(self, b: Self) -> Self { Self::new(self.x + b.x, self.y + b.y) }
    fn sub(self, b: Self) -> Self { Self::new(self.x - b.x, self.y - b.y) }
    fn scale(self, s: f64) -> Self { Self::new(self.x * s, self.y * s) }
    fn dot(self, b: Self) -> f64 { self.x * b.x + self.y * b.y }
    fn cross(self, b: Self) -> f64 { self.x * b.y - self.y * b.x }
    fn norm(self) -> f64 { self.dot(self).sqrt() }
    fn unit(self) -> Self { self.scale(1.0 / self.norm().max(1e-15)) }
    fn rotate(self, radians: f64) -> Self {
        let (s, c) = radians.sin_cos();
        Self::new(self.x*c-self.y*s, self.x*s+self.y*c)
    }
}

struct Surface { vertices: Vec<Vec2>, index: f64, dispersion: f64, loss: f64, mode: u8, parameter: f64, secondary: f64, extra: f64, coating: f64, film_index: f64, film_thickness: f64 }

#[derive(Clone, Copy)]
struct TraceSettings<'a> {
    ambient: f64,
    fresnel: bool,
    min_power: f64,
    field: Option<&'a IndexField>,
}
impl Surface {
    fn contains(&self, p: Vec2) -> bool {
        let mut inside = false;
        for i in 0..self.vertices.len() {
            let a = self.vertices[i];
            let b = self.vertices[(i + 1) % self.vertices.len()];
            if (a.y > p.y) != (b.y > p.y) && p.x < (b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x {
                inside = !inside;
            }
        }
        inside
    }
    fn refractive_index(&self, wavelength: f64) -> f64 {
        (self.index + self.dispersion * ((550.0 / wavelength).powi(2) - 1.0)).max(1.0)
    }
}

struct IndexField {
    x_min: f64, y_min: f64, x_max: f64, y_max: f64,
    nx: usize, ny: usize, step: f64, values: Vec<f64>,
}

impl IndexField {
    fn value(&self, p: Vec2, ambient: f64) -> f64 {
        if p.x < self.x_min || p.x > self.x_max || p.y < self.y_min || p.y > self.y_max {
            return ambient;
        }
        let u = (p.x-self.x_min)/(self.x_max-self.x_min)*(self.nx-1) as f64;
        let v = (p.y-self.y_min)/(self.y_max-self.y_min)*(self.ny-1) as f64;
        let i = (u.floor() as usize).min(self.nx-2);
        let j = (v.floor() as usize).min(self.ny-2);
        let (a,b) = (u-i as f64, v-j as f64);
        let k = j*self.nx+i;
        let lo = self.values[k]*(1.0-a)+self.values[k+1]*a;
        let hi = self.values[k+self.nx]*(1.0-a)+self.values[k+self.nx+1]*a;
        lo*(1.0-b)+hi*b
    }
    fn gradient(&self, p: Vec2, ambient: f64) -> Vec2 {
        let dx = (self.x_max-self.x_min)/(self.nx-1) as f64 * 0.25;
        let dy = (self.y_max-self.y_min)/(self.ny-1) as f64 * 0.25;
        Vec2::new((self.value(p.add(Vec2::new(dx,0.0)),ambient)-self.value(p.sub(Vec2::new(dx,0.0)),ambient))/(2.0*dx),
                  (self.value(p.add(Vec2::new(0.0,dy)),ambient)-self.value(p.sub(Vec2::new(0.0,dy)),ambient))/(2.0*dy))
    }
}

fn medium(surfaces: &[Surface], p: Vec2, wavelength: f64, air: f64, field: Option<&IndexField>) -> f64 {
    surfaces.iter().rev().find(|s| s.mode == 0 && s.contains(p))
        .map(|s| s.refractive_index(wavelength)).unwrap_or_else(|| field.map_or(air, |f| f.value(p,air)))
}

fn direction_derivative(surfaces: &[Surface], field: &IndexField, p: Vec2, direction: Vec2, ambient: f64) -> Vec2 {
    if surfaces.iter().any(|s| s.mode==0 && s.contains(p)) { return Vec2::new(0.0,0.0); }
    let gradient = field.gradient(p,ambient);
    gradient.sub(direction.scale(direction.dot(gradient))).scale(1.0 / field.value(p,ambient))
}

fn dielectric_reflectance(n1: f64, n2: f64, cos_i: f64, cos_t: f64, wavelength: f64,
                          surface: &Surface, fresnel: bool) -> f64 {
    let coefficients = |a: f64, b: f64, ca: f64, cb: f64| {
        ((a*ca-b*cb)/(a*ca+b*cb).max(1e-15), (b*ca-a*cb)/(b*ca+a*cb).max(1e-15))
    };
    let (rs, rp) = coefficients(n1,n2,cos_i,cos_t);
    if surface.film_thickness > 0.0 {
        let nf = surface.film_index;
        let cos_f_squared = 1.0-(n1/nf).powi(2)*(1.0-cos_i*cos_i);
        if cos_f_squared > 0.0 {
            let cos_f = cos_f_squared.sqrt();
            let (s01,p01) = coefficients(n1,nf,cos_i,cos_f);
            let (s12,p12) = coefficients(nf,n2,cos_f,cos_t);
            let phase = 4.0*std::f64::consts::PI*nf*surface.film_thickness*cos_f/wavelength;
            let film = |a: f64,b: f64| {
                let cross = 2.0*a*b*phase.cos();
                ((a*a+b*b+cross)/(1.0+(a*b).powi(2)+cross).max(1e-15)).clamp(0.0,1.0)
            };
            return (film(s01,s12)+film(p01,p12))*0.5;
        }
    }
    if (n1-n2).abs() < 1e-12 { return 0.0; }
    if fresnel || surface.film_thickness > 0.0 { return (rs*rs+rp*rp)*0.5; }
    let r0 = ((n1-n2)/(n1+n2)).powi(2);
    r0+(1.0-r0)*(1.0-cos_i).powi(5)
}

fn trace_ray(surfaces: &[Surface], mut p: Vec2, mut direction: Vec2, wavelength: f64,
             mut intensity: f64, settings: TraceSettings<'_>, bounces: usize, source: usize,
             mut polarization: f64, budget: &mut usize, output: &mut String) {
    let air = settings.ambient;
    let field = settings.field;
    let mut interaction = 0;
    let mut travelled = 0.0;
    while interaction <= bounces {
        if intensity < settings.min_power { break; }
        if *budget == 0 { break; }
        *budget -= 1;
        let mut hit = None;
        let mut distance = field.map_or(1800.0, |f| f.step.min(1800.0-travelled));
        if distance < 0.0001 { break; }
        let mut next_direction = direction;
        let mut path_direction = direction;
        if let Some(f) = field {
            let k1 = direction_derivative(surfaces,f,p,direction,air);
            path_direction = direction.add(k1.scale(distance*0.5)).unit();
            let mid = p.add(path_direction.scale(distance*0.5));
            let k2 = direction_derivative(surfaces,f,mid,path_direction,air);
            next_direction = direction.add(k2.scale(distance)).unit();
        }
        for (index, surface) in surfaces.iter().enumerate() {
            let edge_count = if surface.mode >= 3 { surface.vertices.len()-1 } else { surface.vertices.len() };
            for i in 0..edge_count {
                let a = surface.vertices[i];
                let edge = surface.vertices[(i + 1) % surface.vertices.len()].sub(a);
                let denominator = path_direction.cross(edge);
                if denominator.abs() < 1e-10 { continue; }
                let relative = a.sub(p);
                let t = relative.cross(edge) / denominator;
                let u = relative.cross(path_direction) / denominator;
                if t > 0.0001 && t <= distance && (0.0..=1.0).contains(&u) {
                    distance = t;
                    hit = Some((index, Vec2::new(-edge.y, edge.x).unit()));
                }
            }
        }
        let endpoint = p.add(path_direction.scale(distance));
        // Beer–Lambert power attenuation along the path in a homogeneous material.
        if let Some(material) = surfaces.iter().rev().find(|s| s.mode == 0 && s.contains(p)) {
            intensity *= (-material.extra*distance).exp();
        }
        let hit_surface = hit.map_or(0, |(index, _)| index+1);
        writeln!(output, "{:.6} {:.6} {:.6} {:.6} {:.3} {:.12} {} {}", p.x, p.y, endpoint.x, endpoint.y, wavelength, intensity, source, hit_surface).expect("format ray");
        let Some((index, mut normal)) = hit else {
            if field.is_some() {
                p = endpoint;
                direction = next_direction;
                travelled += distance;
                continue;
            }
            break;
        };
        direction = path_direction;
        let surface = &surfaces[index];
        if surface.mode == 2 { break; }
        if direction.dot(normal) > 0.0 { normal = normal.scale(-1.0); }
        let cos_i = -direction.dot(normal);
        let reflect = direction.add(normal.scale(2.0 * cos_i));
        if surface.mode == 1 || surface.mode == 6 {
            direction = reflect;
        } else if surface.mode == 3 {
            let reflected = intensity * surface.parameter * (1.0-surface.loss);
            if interaction < bounces && reflected >= settings.min_power {
                trace_ray(surfaces, endpoint.add(reflect.scale(0.0002)), reflect, wavelength,
                    reflected, settings, bounces-interaction-1, source, polarization, budget, output);
            }
            intensity *= 1.0-surface.parameter;
        } else if surface.mode == 4 {
            let delta = (wavelength-surface.parameter) / surface.secondary.max(0.001);
            intensity *= (-4.0*std::f64::consts::LN_2*delta*delta).exp();
        } else if surface.mode == 5 {
            intensity *= if polarization < 0.0 { 0.5 } else {
                ((surface.parameter-polarization).to_radians()).cos().powi(2)
            };
            polarization = surface.parameter;
        } else if surface.mode == 7 {
            let tangent = Vec2::new(-normal.y, normal.x);
            let initial = direction.dot(tangent);
            let mut orders = Vec::new();
            for order in -3_i32..=3 {
                let sine = initial + f64::from(order)*wavelength*1e-6*surface.parameter;
                if sine.abs() <= 1.0 {
                    let outgoing = tangent.scale(sine).sub(normal.scale((1.0-sine*sine).sqrt())).unit();
                    orders.push((outgoing, 1.0/(1.0+f64::from(order).abs())));
                }
            }
            let total: f64 = orders.iter().map(|(_, weight)| weight).sum();
            if interaction < bounces {
                for (outgoing, weight) in orders {
                    trace_ray(surfaces, endpoint.add(outgoing.scale(0.0002)), outgoing, wavelength,
                        intensity*weight/total*(1.0-surface.loss), settings, bounces-interaction-1,
                        source, polarization, budget, output);
                }
            }
            break;
        } else if surface.mode == 8 {
            // Phenomenological coupler: desired, counter-directed and through branches.
            let outgoing = direction.rotate(surface.secondary.to_radians());
            for (branch, fraction) in [(outgoing, surface.parameter), (outgoing.scale(-1.0), surface.extra)] {
                if interaction < bounces && intensity*fraction*(1.0-surface.loss) >= settings.min_power {
                    trace_ray(surfaces, endpoint.add(branch.scale(0.0002)), branch, wavelength,
                        intensity*fraction*(1.0-surface.loss), settings, bounces-interaction-1, source, polarization, budget, output);
                }
            }
            intensity *= (1.0-surface.parameter-surface.extra).max(0.0);
        } else if surface.mode == 9 {
            if cos_i.clamp(0.0, 1.0).acos().to_degrees() > surface.parameter {
                intensity *= surface.secondary;
            }
        } else if surface.mode == 10 {
            if polarization >= 0.0 { polarization = (polarization+surface.parameter).rem_euclid(180.0); }
        } else if surface.mode == 11 {
            intensity *= surface.parameter;
        } else if surface.mode == 12 {
            let transmission = if polarization < 0.0 { 0.5 } else {
                ((surface.parameter-polarization).to_radians()).cos().powi(2)
            };
            if interaction < bounces && intensity*(1.0-transmission)*(1.0-surface.loss) >= settings.min_power {
                trace_ray(surfaces, endpoint.add(reflect.scale(0.0002)), reflect, wavelength,
                    intensity*(1.0-transmission)*(1.0-surface.loss), settings, bounces-interaction-1,
                    source, (surface.parameter+90.0).rem_euclid(180.0), budget, output);
            }
            intensity *= transmission;
            polarization = surface.parameter;
        } else if surface.mode == 13 {
            // Ideal thin lens in the paraxial slope approximation.
            let tangent = Vec2::new(-normal.y, normal.x);
            let center = surface.vertices[0].add(surface.vertices[surface.vertices.len()-1]).scale(0.5);
            let height = endpoint.sub(center).dot(tangent);
            let slope = direction.dot(tangent)/cos_i.max(1e-9) - height/surface.parameter;
            direction = normal.scale(-1.0).add(tangent.scale(slope)).unit();
        } else {
            let before = endpoint.sub(direction.scale(0.0002));
            let after = endpoint.add(direction.scale(0.0002));
            let n1 = medium(surfaces, before, wavelength, air, field);
            let n2 = medium(surfaces, after, wavelength, air, field);
            let ratio = n1 / n2;
            let discriminant = 1.0 - ratio * ratio * (1.0 - cos_i * cos_i);
            if discriminant < 0.0 {
                direction = reflect;
            } else {
                let cos_t = discriminant.sqrt();
                direction = direction.scale(ratio).add(normal.scale(ratio*cos_i - cos_t)).unit();
                let reflectance = dielectric_reflectance(n1,n2,cos_i,cos_t,wavelength,surface,settings.fresnel)*surface.coating;
                if settings.fresnel && interaction < bounces && intensity*reflectance*(1.0-surface.loss) >= settings.min_power {
                    trace_ray(surfaces, endpoint.add(reflect.scale(0.0002)), reflect, wavelength,
                        intensity*reflectance*(1.0-surface.loss), settings, bounces-interaction-1,
                        source, polarization, budget, output);
                }
                intensity *= 1.0-reflectance.clamp(0.0, 1.0);
            }
        }
        intensity *= 1.0 - surface.loss;
        p = endpoint.add(direction.scale(0.0002));
        interaction += 1;
        travelled = 0.0;
    }
}

fn optics(lines: std::str::Lines<'_>, output: &mut String) -> Result<(), String> {
    let mut surfaces = Vec::new();
    let mut rays = Vec::new();
    let mut ambient = 1.000293;
    let mut bounces = 16;
    let mut field = None;
    let mut fresnel = false;
    let mut min_power = 0.00001;
    for line in lines {
        let mut fields = line.split_whitespace();
        let kind = fields.next().unwrap_or("");
        let values: Vec<f64> = fields.map(|field| field.parse::<f64>().map_err(|_| "invalid input".to_string())).collect::<Result<_,_>>()?;
        if values.iter().any(|v| !v.is_finite()) { return Err("non-finite input".into()); }
        match kind {
            "ENV" if values.len() == 2 => { ambient = values[0]; bounces = values[1] as usize; }
            "ENV" if values.len() == 4 => { ambient = values[0]; bounces = values[1] as usize; fresnel = values[2] != 0.0; min_power = values[3]; }
            "FIELD" if values.len() >= 11 => {
                let nx = values[4] as usize;
                let ny = values[5] as usize;
                if !(2..=129).contains(&nx) || !(2..=129).contains(&ny) || values.len()!=7+nx*ny || values[2]<=values[0] || values[3]<=values[1] || !(1.0..=25.0).contains(&values[6]) || values[7..].iter().any(|v| !(1.0..=5.0).contains(v)) {
                    return Err("invalid refractive index field".into());
                }
                field=Some(IndexField{x_min:values[0],y_min:values[1],x_max:values[2],y_max:values[3],nx,ny,step:values[6],values:values[7..].to_vec()});
            }
            "SURFACE" if values.len() >= 10 && (values.len()-6)%2 == 0 => {
                let vertices = values[6..].chunks_exact(2).map(|v| Vec2::new(v[0], v[1])).collect();
                surfaces.push(Surface { mode: values[0] as u8, index: values[1], dispersion: values[2], loss: values[3], parameter: values[4], secondary: values[5], extra: 0.0, coating: 1.0, film_index: 1.38, film_thickness: 0.0, vertices });
            }
            "SURFACE2" if values.len() >= 12 && (values.len()-8)%2 == 0 => {
                let vertices = values[8..].chunks_exact(2).map(|v| Vec2::new(v[0], v[1])).collect();
                surfaces.push(Surface { mode: values[0] as u8, index: values[1], dispersion: values[2], loss: values[3], parameter: values[4], secondary: values[5], extra: values[6], coating: values[7], film_index: 1.38, film_thickness: 0.0, vertices });
            }
            "SURFACE3" if values.len() >= 14 && (values.len()-10)%2 == 0 => {
                let vertices = values[10..].chunks_exact(2).map(|v| Vec2::new(v[0], v[1])).collect();
                surfaces.push(Surface { mode: values[0] as u8, index: values[1], dispersion: values[2], loss: values[3], parameter: values[4], secondary: values[5], extra: values[6], coating: values[7], film_index: values[8], film_thickness: values[9], vertices });
            }
            "RAY" if values.len() == 8 => rays.push(values),
            "" => (),
            _ => return Err("invalid optics record".into()),
        }
    }
    let mut budget = 60000;
    let settings = TraceSettings { ambient, fresnel, min_power, field: field.as_ref() };
    for ray in rays {
        trace_ray(&surfaces, Vec2::new(ray[0],ray[1]), Vec2::new(ray[2],ray[3]).unit(), ray[4], ray[5], settings, bounces, ray[6] as usize, ray[7], &mut budget, output);
        if budget == 0 { break; }
    }
    if budget == 0 { output.push_str("-1\n"); }
    Ok(())
}

fn mechanics(line: &str, output: &mut String) -> Result<(), String> {
    let p: Vec<f64> = line.split_whitespace().map(|v| v.parse::<f64>().map_err(|_| "invalid parameter".to_string())).collect::<Result<_,_>>()?;
    if p.len() != 12 || p.iter().any(|v| !v.is_finite()) { return Err("invalid mechanics parameters".into()); }
    let (speed, angle, height, mass, gravity, density, drag, area, wind, duration, restitution, dt) =
        (p[0],p[1].to_radians(),p[2],p[3],p[4],p[5],p[6],p[7],p[8],p[9],p[10],p[11]);
    let mut position = Vec2::new(0.0, height);
    let mut velocity = Vec2::new(speed*angle.cos(), speed*angle.sin());
    let acceleration = |v: Vec2| {
        let relative = v.sub(Vec2::new(wind, 0.0));
        Vec2::new(0.0,-gravity).sub(relative.scale(0.5*density*drag*area*relative.norm()/mass))
    };
    let steps = (duration/dt).ceil() as usize;
    for i in 0..=steps {
        let t = i as f64 * dt;
        if i % 5 == 0 || i == steps {
            writeln!(output, "{:.5} {:.7} {:.7} {:.7} {:.7}", t, position.x,position.y,velocity.x,velocity.y).expect("format trajectory");
        }
        if position.y <= 0.0 && velocity.y <= 0.0 && velocity.y.abs() < 0.025 { break; }
        // Fourth-order Runge-Kutta integration of position and velocity.
        let a1 = acceleration(velocity);
        let v2 = velocity.add(a1.scale(dt*0.5));
        let a2 = acceleration(v2);
        let v3 = velocity.add(a2.scale(dt*0.5));
        let a3 = acceleration(v3);
        let v4 = velocity.add(a3.scale(dt));
        let a4 = acceleration(v4);
        position = position.add(velocity.add(v2.scale(2.0)).add(v3.scale(2.0)).add(v4).scale(dt/6.0));
        velocity = velocity.add(a1.add(a2.scale(2.0)).add(a3.scale(2.0)).add(a4).scale(dt/6.0));
        if position.y < 0.0 {
            position.y = 0.0;
            if velocity.y < 0.0 { velocity.y *= -restitution; }
            if velocity.y.abs() < 0.025 {
                writeln!(output, "{:.5} {:.7} {:.7} {:.7} 0", t+dt, position.x, position.y, velocity.x).expect("format trajectory");
                break;
            }
        }
    }
    Ok(())
}

pub fn run(input: &str) -> Result<String, String> {
    let mut output = String::new();
    let mut lines = input.lines();
    match lines.next() {
        Some("OPTICS") => optics(lines, &mut output)?,
        Some("MECHANICS") => mechanics(lines.next().unwrap_or(""), &mut output)?,
        _ => return Err("unknown simulation".into()),
    }
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::run;

    fn detector_power(output: &str, surface: usize) -> f64 {
        output.lines().filter_map(|line| {
            let row: Vec<f64> = line.split_whitespace().map(|v| v.parse().unwrap()).collect();
            (row.len() == 8 && row[7] == surface as f64).then(|| row[5])
        }).sum()
    }

    #[test]
    fn directional_coupler_conserves_power() {
        let output = run("OPTICS\nENV 1 16 0 0.000000001\n\
            SURFACE2 8 1 0 0 0.6 90 0.005 1 0 -5 0 5\n\
            SURFACE 2 1 0 0 0 1 -20 59 20 59 20 61 -20 61\n\
            SURFACE 2 1 0 0 0 1 -20 -61 20 -61 20 -59 -20 -59\n\
            SURFACE 2 1 0 0 0 1 59 -20 61 -20 61 20 59 20\n\
            RAY -50 0 1 0 530 1 1 -1").unwrap();
        for (surface, expected) in [(2, 0.6), (3, 0.005), (4, 0.395)] {
            assert!((detector_power(&output, surface) - expected).abs() < 1e-9);
        }
    }

    #[test]
    fn fresnel_slab_accounts_for_reflected_and_transmitted_rays() {
        let output = run("OPTICS\nENV 1 32 1 0.000000001\n\
            SURFACE2 0 1.5 0 0 0 1 0 1 -10 -20 10 -20 10 20 -10 20\n\
            SURFACE 2 1 0 0 0 1 -61 -20 -59 -20 -59 20 -61 20\n\
            SURFACE 2 1 0 0 0 1 59 -20 61 -20 61 20 59 20\n\
            RAY -50 0 1 0 530 1 1 -1").unwrap();
        let reflected = detector_power(&output, 2);
        let transmitted = detector_power(&output, 3);
        assert!((reflected - 2.0*0.04/(1.0+0.04)).abs() < 1e-8);
        assert!((reflected + transmitted - 1.0).abs() < 1e-8);
    }

    #[test]
    fn bulk_absorption_scales_with_path_length() {
        let output = run("OPTICS\nENV 1 16 0 0.000000001\n\
            SURFACE2 0 1 0 0 0 1 0.1 1 -5 -20 5 -20 5 20 -5 20\n\
            SURFACE 2 1 0 0 0 1 59 -20 61 -20 61 20 59 20\n\
            RAY -50 0 1 0 530 1 1 -1").unwrap();
        assert!((detector_power(&output, 2) - (-1.0_f64).exp()).abs() < 1e-5);
    }

    #[test]
    fn quarter_wave_coating_suppresses_normal_reflection() {
        let film = 1.5_f64.sqrt();
        let thickness = 530.0/(4.0*film);
        let input = format!("OPTICS\nENV 1 16 1 0.000000001\n\
            SURFACE3 0 1.5 0 0 0 1 0 1 {film} {thickness} -10 -20 10 -20 10 20 -10 20\n\
            SURFACE 2 1 0 0 0 1 -61 -20 -59 -20 -59 20 -61 20\n\
            SURFACE 2 1 0 0 0 1 59 -20 61 -20 61 20 59 20\n\
            RAY -50 0 1 0 530 1 1 -1");
        let output = run(&input).unwrap();
        assert!(detector_power(&output, 2) < 1e-9);
        assert!((detector_power(&output, 3)-1.0).abs() < 1e-9);
    }
}

#[cfg(target_arch = "wasm32")]
mod browser {
    use super::run;
    use std::cell::RefCell;

    thread_local! {
        static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
        static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    }

    #[no_mangle]
    pub extern "C" fn input_buffer(size: usize) -> *mut u8 {
        INPUT.with(|input| {
            let mut input = input.borrow_mut();
            input.resize(size, 0);
            input.as_mut_ptr()
        })
    }

    #[no_mangle]
    pub extern "C" fn simulate() -> i32 {
        let result = INPUT.with(|input| {
            let input = input.borrow();
            std::str::from_utf8(&input).map_err(|err| err.to_string()).and_then(run)
        });
        let (message, status) = match result {
            Ok(text) => (text, 0),
            Err(error) => (error, 1),
        };
        OUTPUT.with(|output| *output.borrow_mut() = message.into_bytes());
        status
    }

    #[no_mangle]
    pub extern "C" fn output_buffer() -> *const u8 {
        OUTPUT.with(|output| output.borrow().as_ptr())
    }

    #[no_mangle]
    pub extern "C" fn output_length() -> usize {
        OUTPUT.with(|output| output.borrow().len())
    }
}
