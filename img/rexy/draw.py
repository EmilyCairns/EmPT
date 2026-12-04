# Hatch Rexy stages, drawn in the style of Emily's Rexy: red outline,
# white body, pink offset shading, light-blue accents.
R, P, BL, W = '#D23A34', '#F4BFC7', '#C1D3E9', '#FFFFFF'
def svg(inner): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" stroke-linecap="round" stroke-linejoin="round">{inner}</svg>'
ground = f'<ellipse cx="60" cy="108" rx="28" ry="4.5" fill="{P}"/>'
def egg(rot=0, crack=False, wobble=False):
    g = (f'<ellipse cx="56" cy="69" rx="30" ry="38" fill="{P}"/>'
         f'<ellipse cx="60" cy="67" rx="30" ry="38" fill="{W}" stroke="{R}" stroke-width="3"/>'
         f'<ellipse cx="49" cy="50" rx="6" ry="5" fill="{BL}" stroke="{R}" stroke-width="2"/>'
         f'<ellipse cx="72" cy="82" rx="7" ry="5.5" fill="{BL}" stroke="{R}" stroke-width="2"/>'
         f'<ellipse cx="70" cy="42" rx="3.5" ry="3" fill="{BL}" stroke="{R}" stroke-width="2"/>'
         f'<ellipse cx="45" cy="80" rx="3.5" ry="3" fill="{BL}" stroke="{R}" stroke-width="2"/>')
    if crack:
        g += f'<polyline points="31,66 39,60 45,68 52,58 58,67 65,59 71,68 78,61 89,66" fill="none" stroke="{R}" stroke-width="3"/>'
    out = ground + f'<g transform="rotate({rot} 60 104)">{g}</g>'
    if wobble:
        out += (f'<path d="M20 52 Q 14 64 20 76" fill="none" stroke="{R}" stroke-width="2.6"/>'
                f'<path d="M100 52 Q 106 64 100 76" fill="none" stroke="{R}" stroke-width="2.6"/>'
                f'<path d="M13 56 Q 9 64 13 72" fill="none" stroke="{R}" stroke-width="2"/>'
                f'<path d="M107 56 Q 111 64 107 72" fill="none" stroke="{R}" stroke-width="2"/>')
    return svg(out)
def eye(cx, cy, r=4):
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{R}"/><circle cx="{cx+1.2}" cy="{cy-1.3}" r="{r*0.35:.1f}" fill="{W}"/>'
def spikes(pts):
    return ''.join(f'<path d="M{x-4} {y} L{x} {y-7} L{x+4} {y}" fill="{W}" stroke="{R}" stroke-width="2.4"/>' for x, y in pts)
def hatchling():
    head = (f'<path d="M37 76 C 34 52 46 36 64 37 C 82 38 92 49 90 60 C 89 68 82 71 74 70 L 64 70" fill="{P}" transform="translate(-3 2)"/>'
            + f'<g transform="rotate(-18 40 40)">' + spikes([(43, 41), (52, 37)]) + '</g>'
            + f'<path d="M37 76 C 34 52 46 36 64 37 C 82 38 92 49 90 60 C 89 68 82 71 74 70 L 64 70 L 60 78" fill="{W}" stroke="{R}" stroke-width="3"/>'
            + eye(67, 50) + f'<circle cx="86" cy="55" r="1.6" fill="{R}"/>'
            + f'<path d="M74 63 Q 80 66 86 62" fill="none" stroke="{R}" stroke-width="2.4"/>'
            + f'<path d="M58 30 L 63 25 L 67 31 L 72 26 L 76 33" fill="none" stroke="{R}" stroke-width="2.4"/>'
            + f'<path d="M56 33 Q 66 22 78 35" fill="{W}" stroke="{R}" stroke-width="2.6"/>')
    shell = (f'<path d="M28 74 L36 65 L43 74 L50 64 L57 74 L64 64 L71 74 L78 65 L85 74 L92 66 C 94 104 26 104 28 74 Z" fill="{P}" transform="translate(-3 2)"/>'
             f'<path d="M28 74 L36 65 L43 74 L50 64 L57 74 L64 64 L71 74 L78 65 L85 74 L92 66 C 94 104 26 104 28 74 Z" fill="{W}" stroke="{R}" stroke-width="3"/>'
             f'<ellipse cx="46" cy="88" rx="5" ry="4" fill="{BL}" stroke="{R}" stroke-width="2"/><ellipse cx="74" cy="90" rx="4" ry="3" fill="{BL}" stroke="{R}" stroke-width="2"/>'
             f'<path d="M30 84 L 34 82" stroke="{R}" stroke-width="2"/>')
    return svg(ground + head + shell)
def little():
    tail = f'<path d="M44 86 C 30 88 20 84 12 74 C 24 78 34 78 44 74 Z" fill="{W}" stroke="{R}" stroke-width="3"/>' + spikes([(24, 79), (33, 80)])
    body = (f'<ellipse cx="57" cy="80" rx="21" ry="24" fill="{P}"/>'
            f'<ellipse cx="60" cy="78" rx="21" ry="24" fill="{W}" stroke="{R}" stroke-width="3"/>'
            f'<ellipse cx="65" cy="84" rx="11" ry="14" fill="{BL}" stroke="{R}" stroke-width="2.4"/>')
    legs = (f'<path d="M48 98 L 46 108 L 56 108 L 56 99" fill="{W}" stroke="{R}" stroke-width="3"/>'
            f'<path d="M66 99 L 66 108 L 76 108 L 74 98" fill="{W}" stroke="{R}" stroke-width="3"/>')
    head = (spikes([(44, 38), (50, 33)])
            + f'<path d="M42 56 C 38 38 50 26 66 27 C 84 28 94 38 92 50 C 91 58 84 61 76 60 L 64 60 C 54 62 46 62 42 56 Z" fill="{W}" stroke="{R}" stroke-width="3"/>'
            + eye(68, 40) + f'<circle cx="88" cy="45" r="1.6" fill="{R}"/>'
            + f'<path d="M72 53 Q 79 57 86 52" fill="none" stroke="{R}" stroke-width="2.4"/>')
    arm_db = (f'<path d="M73 70 L 84 66" stroke="{R}" stroke-width="3"/>'
              f'<rect x="81" y="58" width="5" height="12" rx="2" fill="{BL}" stroke="{R}" stroke-width="2"/>'
              f'<rect x="89" y="58" width="5" height="12" rx="2" fill="{BL}" stroke="{R}" stroke-width="2"/>'
              f'<path d="M86 64 L 89 64" stroke="{R}" stroke-width="2.4"/>')
    return svg(ground + tail + legs + body + head + arm_db)
def crown():
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40" stroke-linejoin="round">'
            f'<path d="M6 34 L 4 10 L 18 22 L 30 4 L 42 22 L 56 10 L 54 34 Z" fill="{P}" transform="translate(-2 2)"/>'
            f'<path d="M6 34 L 4 10 L 18 22 L 30 4 L 42 22 L 56 10 L 54 34 Z" fill="#FFE9A8" stroke="{R}" stroke-width="3"/>'
            f'<circle cx="30" cy="25" r="4" fill="{BL}" stroke="{R}" stroke-width="2"/></svg>')
open('stage-0.svg', 'w').write(svg(ground + f'<ellipse cx="60" cy="67" rx="30" ry="38" fill="none" stroke="{R}" stroke-width="2.6" stroke-dasharray="6 6" opacity=".5"/>'))
open('stage-1.svg', 'w').write(egg())
open('stage-2.svg', 'w').write(egg(rot=-8, crack=True, wobble=True))
open('stage-3.svg', 'w').write(hatchling())
open('stage-4.svg', 'w').write(little())
open('crown.svg', 'w').write(crown())
