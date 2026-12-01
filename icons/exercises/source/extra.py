"""EmPT extra icons: the exercises added after the first program set.
Same v2.1 style (48 grid, ink figures with a bun, terracotta for the thing
that moves, beige equipment, peach backdrop). Each entry:
(slug, label, [library names], parts)."""
from icons import (ICONS as BASE, B, L, A, F, Head, Plate, Disc, Ring, Rect, Path, Shadow, MAT, KB, DB, Far)
from program import T, TR, Band, DBs, DBV, Roller, Arrow, TMAT, bridge, bench_lying, seat_side

def up_arrow(x, y1, y2):            # vertical accent arrow pointing to y2
    d = 1 if y2 > y1 else -1
    return [A([(x, y1), (x, y2)]), A([(x - 3.4, y2 - 3.4 * d), (x, y2), (x + 3.4, y2 - 3.4 * d)])]
def stand(head=(21, 9.5), hip=(21, 27), arms=None, bun="r"):
    """Side-on standing figure facing right; arms = list of near-arm points (from shoulder)."""
    x = head[0]
    p = [Far([(x, 27), (x - 2.5, 39.8)]), B([(x, 15), (x, 27), (x + 0.5, 39.8)])]
    if arms: p += [B(arms)]
    return p + Head(*head, bun=bun)
def column():                         # cable / machine column on the right
    return [TR(37, 3, 6, 39.5)]

X = []
def icon(slug, label, names, parts): X.append((slug, label, names, parts))

# ---------------- Main barbell lifts ----------------
icon("front-squat", "Barbell Front Squat", ["Barbell Front Squat", "Front Squat"], [Shadow(25),
   Far([(17, 28), (26, 30), (23, 39.8)]),
   B([(23.5, 15.5), (17, 28), (28, 29), (25.5, 39.8)]),
   B([(23.5, 16.5), (30.5, 19.5), (28.5, 16.5)]),
   *Plate(30.5, 15.5, 3.8),
   *Head(21.5, 9.6, 4.3, bun="r")])
icon("trap-bar-deadlift", "Trap Bar Deadlift", ["Trap Bar Deadlift", "Hex Bar Deadlift"], [Shadow(24, 12),
   Far([(17.5, 24), (24, 31), (22.5, 39.8)]),
   B([(28.5, 15.5), (17.5, 24), (25.5, 31), (24.5, 39.8)]),
   B([(28, 16.5), (24.5, 31)]),
   Path("M12 31 L 18 27 L 31 27 L 37 31 L 31 35 L 18 35 Z", 2.6),
   *Plate(9.5, 31, 3.6), *Plate(39.5, 31, 3.6),
   *Head(32.5, 11.5, bun="r")])
icon("sumo-deadlift", "Sumo Deadlift", ["Sumo Deadlift"], [Shadow(24, 14),
   B([(24, 13.5), (24, 25)]),
   B([(14, 39.8), (16.5, 30), (24, 25), (31.5, 30), (34, 39.8)]),
   B([(24, 15.5), (22.5, 33.5)]), Far([(24, 15.5), (25.5, 33.5)]),
   A([(9, 34), (39, 34)], 2.8), *Plate(6.5, 34, 4), *Plate(41.5, 34, 4),
   *Head(24, 8.5, 4.4, bun="f")])

# ---------------- Weightlifting ----------------
def wide_bar(y, x1=8, x2=40):        # front-on barbell with plates
    return [A([(x1 + 2, y), (x2 - 2, y)], 2.8), Rect(x1 - 0.5, y - 4.8, 4.4, 9.6, 2.2), Rect(x2 - 3.9, y - 4.8, 4.4, 9.6, 2.2)]
def front_legs(depth, hip_y):
    if depth == "deep":
        return [B([(15.5, 39.8), (12.5, hip_y + 1), (24, hip_y), (35.5, hip_y + 1), (32.5, 39.8)])]
    if depth == "power":
        return [B([(17.5, 39.8), (16, hip_y + 5), (24, hip_y), (32, hip_y + 5), (30.5, 39.8)])]
    return [B([(21, 39.8), (24, hip_y), (27, 39.8)])]
def overhead_front(depth):            # front-on, bar locked out overhead
    hip = {"deep": 30, "power": 28, "tall": 27}[depth]
    sh = hip - 11
    bar = sh - 10
    return [Shadow(24, 13), *wide_bar(bar), B([(11, bar + 0.5), (20, sh), (28, sh), (37, bar + 0.5)]),
            B([(24, sh), (24, hip)]), *front_legs(depth, hip), *Head(24, sh - 4.8, 4.2, bun="f")]
def rack_front(depth):                # front-on, bar on the shoulders (clean / front squat)
    hip = {"deep": 30, "power": 28, "tall": 27}[depth]
    sh = hip - 11
    return [Shadow(24, 13), B([(24, sh), (24, hip)]), *front_legs(depth, hip),
            B([(16.5, sh + 5.5), (20, sh), (28, sh), (31.5, sh + 5.5)]),
            *wide_bar(sh - 0.5), *Head(24, sh - 5.6, 4.2, bun="f")]
def hang(bar_y=27):
    p = [Shadow(22), Far([(20.5, 27), (18.5, 39.8)]), B([(23, 15), (20.5, 27), (21.5, 39.8)]),
         B([(23, 16.5), (24.5, bar_y)]), *Plate(25.5, bar_y + 1, 3.8)]
    return p + Head(25.5, 9.8, 4.3, bun="r")

icon("snatch", "Snatch", ["Snatch", "Squat Snatch"], overhead_front("deep"))
icon("power-snatch", "Power Snatch", ["Power Snatch"], overhead_front("power"))
icon("hang-snatch", "Hang Snatch", ["Hang Snatch", "Hang Power Snatch"], hang(27) + up_arrow(36, 26, 8))
icon("overhead-squat", "Overhead Squat", ["Overhead Squat"], overhead_front("deep"))
icon("snatch-balance", "Snatch Balance", ["Snatch Balance"], overhead_front("deep") + up_arrow(42.5, 19, 33))
icon("muscle-snatch", "Muscle Snatch", ["Muscle Snatch"], overhead_front("tall"))
icon("clean", "Clean", ["Clean", "Squat Clean"], rack_front("deep"))
icon("power-clean", "Power Clean", ["Power Clean"], rack_front("power"))
icon("hang-clean", "Hang Clean", ["Hang Clean", "Hang Power Clean"], hang(27) + up_arrow(35, 26, 12))
def split_overhead():
    return [Shadow(22, 14),
       Far([(21, 26), (15.5, 35.5), (9, 39.8)]),
       B([(21.5, 14.5), (21, 26), (29.5, 30), (30, 39.8)]),
       B([(21, 26), (15.5, 35.5), (9, 39.8)]),
       B([(21.5, 16), (21, 7.5)]), *Plate(21, 6.8, 3.9),
       *Head(26, 12.2, 4.2, bun="r")]
icon("split-jerk", "Split Jerk", ["Split Jerk", "Jerk"], split_overhead())
icon("clean-and-jerk", "Clean and Jerk", ["Clean and Jerk"], split_overhead() + up_arrow(38, 32, 14))
icon("push-press", "Push Press", ["Push Press"], overhead_front("tall") + up_arrow(42.5, 33, 19))
icon("push-jerk", "Push Jerk", ["Push Jerk", "Power Jerk"], overhead_front("power") + up_arrow(42.5, 33, 19))
def pull_ext():                        # triple extension on toes, bar at hips
    return [Shadow(24),
       Far([(22.5, 26), (21.5, 37), (23, 39.8)]),
       B([(23, 14), (22.5, 26), (24, 37), (26, 39.8)]),
       B([(23, 15.5), (24.5, 25.5)]), *Plate(25.5, 26.5, 3.8),
       *Head(22.5, 8.5, 4.3, bun="r")]
icon("clean-pull", "Clean Pull", ["Clean Pull", "Clean High Pull"], pull_ext() + up_arrow(35, 30, 14))
icon("snatch-pull", "Snatch Pull", ["Snatch Pull", "Snatch High Pull"], pull_ext() + up_arrow(35, 30, 14) + [A([(31.5, 34), (38.5, 34)], 2.2)])
icon("snatch-grip-rdl", "Snatch Grip Romanian Deadlift", ["Snatch Grip Romanian Deadlift"], [Shadow(22, 11),
   Far([(15, 23), (20.5, 31), (19, 39.8)]),
   B([(30, 17.5), (15, 23), (22, 31), (21, 39.8)]),
   B([(29, 18.5), (26.5, 30.5)]), *Plate(26.5, 32.5, 4.8),
   *Head(34.5, 14, bun="r")])
icon("jerk-footwork", "Jerk Footwork Drill", ["Jerk Footwork Drill"], [Shadow(22, 14),
   Far([(21, 26), (15.5, 35.5), (9, 39.8)]),
   B([(21.5, 14.5), (21, 26), (29.5, 30), (30, 39.8)]),
   B([(21, 26), (15.5, 35.5), (9, 39.8)]),
   B([(21.5, 15.5), (19, 22)]), B([(21.5, 15.5), (26, 21)]),
   *Arrow(31, 11, 41), *Arrow(17, 11, 7),
   *Head(21.5, 9, 4.3, bun="r")])

# ---------------- Lower body ----------------
icon("db-rdl", "Dumbbell Romanian Deadlift", ["Dumbbell Romanian Deadlift", "Dumbbell RDL"], [Shadow(22, 11),
   Far([(15, 23), (20.5, 31), (19, 39.8)]),
   B([(30, 17.5), (15, 23), (22, 31), (21, 39.8)]),
   B([(29, 18.5), (27.5, 29.5)]), *DBV(27.5, 32.5),
   *Head(34.5, 14, bun="r")])
icon("db-step-up", "Dumbbell Step Up", ["Dumbbell Step Up", "Step Up"], [Shadow(24, 14),
   TR(22, 30, 17, 12, 2.5),
   Far([(19.5, 23), (17, 32), (14.5, 39.8)]),
   B([(20, 11), (19.5, 23), (27.5, 22.5), (28, 30)]),
   B([(20, 13), (21.5, 22)]), *DBV(21.5, 25),
   *Head(20.5, 6, 4.2, bun="r"), *up_arrow(42, 26, 12)])
icon("db-sumo-squat", "Dumbbell Sumo Squat", ["Dumbbell Sumo Squat", "Sumo Squat"], [Shadow(24, 14),
   B([(24, 14), (24, 26)]),
   B([(14.5, 39.8), (13.5, 30), (24, 26), (34.5, 30), (33.5, 39.8)]),
   B([(20.5, 16), (22.5, 27)]), B([(27.5, 16), (25.5, 27)]),
   *DBV(24, 31),
   *Head(24, 8.8, 4.4, bun="f")])
def machine_seat_leg(kind):
    p = [T([(9, 10), (10.5, 30)], 5), T([(10, 32), (24, 32)], 4), T([(17, 32.5), (17, 41)]), T([(9, 41), (25, 41)])]
    if kind == "ext":
        p += [Far([(12, 30), (24, 29.5), (32.5, 27)]), B([(11, 13), (12, 30), (24, 29.5), (35, 24)]), *Roller(36.5, 26, 3.2)]
    else:
        p += [Far([(12, 30), (24, 29.5), (25, 39)]), B([(11, 13), (12, 30), (24, 29.5), (28, 38.5)]), *Roller(30.5, 37.5, 3.2)]
    return p + [B([(11.5, 15), (18, 24), (20, 31)]), *Head(12.5, 7.5, 4.3, bun="r")]
icon("leg-extension", "Leg Extension", ["Leg Extension", "Machine Leg Extension"], machine_seat_leg("ext") + up_arrow(42.5, 36, 22))
icon("seated-leg-curl", "Seated Leg Curl", ["Seated Leg Curl", "Machine Seated Leg Curl"], machine_seat_leg("curl") + up_arrow(42.5, 22, 36))
icon("lying-leg-curl", "Lying Leg Curl", ["Lying Leg Curl", "Machine Lying Leg Curl"], [
   T([(5, 31.5), (34, 31.5)], 4), T([(9, 32), (9, 41)]), T([(30, 32), (30, 41)]),
   B([(10.5, 27.5), (28, 28), (36.5, 18.5)]), *Roller(37.5, 16, 3.2),
   B([(10.5, 27.5), (6, 33)]),
   *Head(6.8, 23.5, 4.2, bun="up"), Path("M43 30 A 10 10 0 0 0 44 18", 2.4)])
icon("hack-squat", "Hack Squat", ["Hack Squat", "Machine Hack Squat"], [Shadow(26, 13),
   T([(10, 6), (26, 40)], 4), T([(26, 41), (40, 41)], 3.4),
   Far([(14.5, 28), (27.5, 29), (32.5, 39.8)]),
   B([(12.5, 16.5), (16, 28), (29, 28.5), (34, 39.8)]),
   A([(9.5, 13.5), (17.5, 13.5)], 3.4),
   B([(13, 17.5), (16, 14)]),
   *Head(15, 9.5, 4.2, bun="r")])
icon("hip-adduction", "Hip Adduction Machine", ["Hip Adduction Machine", "Machine Seated Adduction", "Machine Hip Adduction"], [
   T([(8, 41), (40, 41)], 3), T([(24, 34), (24, 41)], 3), T([(14, 33), (34, 33)], 4.5),
   B([(24, 15), (24, 29.5)]), B([(17.5, 39.5), (17, 30), (24, 29.5), (31, 30), (30.5, 39.5)]),
   B([(20.5, 17), (17.5, 29)]), B([(27.5, 17), (30.5, 29)]),
   A([(13.2, 30), (13.2, 38)], 3.6), A([(34.8, 30), (34.8, 38)], 3.6),
   *Arrow(5, 24, 11), *Arrow(43, 24, 37),
   *Head(24, 9.8, 4.4, bun="f")])
icon("cable-glute-kickback", "Cable Glute Kickback", ["Cable Glute Kickback", "Glute Kickback Machine", "Glute Kickback"], [Shadow(20, 11),
   TR(4, 3, 6, 39.5), F([(9, 37), (26, 31)], 1.6),
   B([(31, 16), (24.5, 25), (25.5, 39.8)]),
   B([(24.5, 25), (14.5, 31)]), A([(15.5, 31.2), (12.5, 33.5)], 2.6),
   B([(30, 17), (35, 23)]),
   *Head(34.5, 11.5, 4.3, bun="r")])
icon("glute-bridge", "Glute Bridge", ["Glute Bridge", "Bodyweight Glute Bridge"], bridge())
icon("cossack-squat", "Cossack Squat", ["Cossack Squat"], [Shadow(24, 15),
   B([(18, 15), (17, 28)]),
   B([(9.5, 39.8), (12, 32), (17, 28), (29, 33), (41, 39.8)]),
   B([(18, 17), (26, 21.5)]), Far([(18, 17), (25, 24)]),
   *Head(18.5, 9.8, 4.4, bun="f")])
icon("kb-deadlift", "Kettlebell Deadlift", ["Kettlebell Deadlift"], [Shadow(24, 11),
   Far([(16.5, 23.5), (23.5, 30.5), (22, 39.8)]),
   B([(29.5, 16), (16.5, 23.5), (24.5, 30.5), (23.5, 39.8)]),
   B([(29, 17), (29.5, 29)]),
   *KB(29.5, 35, 4.6),
   *Head(33.8, 12, bun="r")])

# ---------------- Upper body: push ----------------
def seated_bench_front():
    return [T([(15, 33), (33, 33)], 4.5), T([(24, 33.5), (24, 41)], 3), T([(14, 41), (34, 41)], 3)]
icon("db-shoulder-press", "Dumbbell Shoulder Press", ["Dumbbell Shoulder Press", "Seated Dumbbell Shoulder Press"], [
   *seated_bench_front(),
   B([(24, 17), (24, 29)]), B([(18, 39.5), (17.5, 30), (24, 29), (30.5, 30), (30, 39.5)]),
   B([(12.5, 8.5), (12.5, 16.5), (20, 17), (28, 17), (35.5, 16.5), (35.5, 8.5)]),
   *DBV(12.5, 6.2), *DBV(35.5, 6.2),
   *Head(24, 11.8, 4.2, bun="f")])
icon("incline-db-press", "Incline Dumbbell Press", ["Incline Dumbbell Press", "Incline Dumbbell Bench Press"], [Shadow(24, 15),
   T([(6, 18), (20, 33)], 4), T([(20, 33), (33, 33)], 4), T([(26, 33.5), (26, 41)], 3),
   Far([(19.5, 30.5), (31, 31), (34.5, 39.8)]),
   B([(10.5, 21.5), (19.5, 31), (31.5, 30.5), (35.5, 39.8)]),
   B([(13, 23.5), (21, 13)]), *DBs(18.5, 10.5),
   *Head(7.5, 16.5, 4.2, bun="up")])
icon("arnold-press", "Dumbbell Arnold Press", ["Dumbbell Arnold Press", "Arnold Press"], [
   *seated_bench_front(),
   B([(24, 17), (24, 29)]), B([(18, 39.5), (17.5, 30), (24, 29), (30.5, 30), (30, 39.5)]),
   B([(20, 17), (14.5, 23), (17, 14)]), B([(28, 17), (35.5, 8.5)]),
   *DBs(14.5, 12.5), *DBV(35.5, 6.2),
   Path("M7 21 A 7 7 0 0 1 10 10", 2.4), A([(7.4, 12.8), (10, 10), (12.8, 12.6)], 2.4),
   *Head(24, 11.8, 4.2, bun="f")])
icon("assisted-dip", "Assisted Dip", ["Assisted Dip", "Machine Dip", "Dip"], [
   T([(10, 18.5), (10, 41)], 3.4), T([(38, 18.5), (38, 41)], 3.4), T([(16, 36), (32, 36)], 4),
   A([(8, 18.5), (15, 18.5)], 3.4), A([(33, 18.5), (40, 18.5)], 3.4),
   B([(14, 18.5), (15.5, 11), (20, 9.5), (28, 9.5), (32.5, 11), (34, 18.5)]),
   B([(24, 9.5), (24, 24)]), B([(20, 34), (19.5, 27), (24, 24), (28.5, 27), (28, 34)]),
   *Head(24, 4.4, 3.8, bun="f")])
icon("cable-chest-fly", "Cable Chest Fly", ["Cable Chest Fly", "Cable Fly"], [Shadow(24, 12),
   TR(2, 3, 5, 39.5), TR(41, 3, 5, 39.5),
   F([(6.5, 8), (17, 21)], 1.6), F([(41.5, 8), (31, 21)], 1.6),
   B([(24, 15), (24, 27)]), B([(21, 39.8), (24, 27), (27, 39.8)]),
   B([(17, 21.5), (19.5, 16.5), (28.5, 16.5), (31, 21.5)]),
   Disc(17, 21.5, 2.2), Disc(31, 21.5, 2.2),
   *Arrow(12, 30, 19), *Arrow(36, 30, 29),
   *Head(24, 9.5, 4.4, bun="f")])
icon("cable-lateral-raise", "Cable Lateral Raise", ["Cable Lateral Raise"], [Shadow(22),
   TR(37, 3, 6, 39.5), F([(38, 37), (31, 18.5)], 1.6),
   B([(21, 15), (21, 27)]), B([(18, 39.8), (21, 27), (24, 39.8)]),
   B([(21, 16.5), (31, 18)]), Disc(31.5, 18, 2.2),
   B([(21, 16.5), (16.5, 26)]),
   *Head(21, 9.5, 4.4, bun="f")])
icon("cable-overhead-tricep", "Cable Overhead Tricep Extension", ["Cable Overhead Tricep Extension", "Overhead Tricep Extension"], [Shadow(26, 12),
   TR(4, 3, 6, 39.5), F([(9, 34), (33, 9)], 1.6),
   Far([(24, 27), (20.5, 39.8)]), B([(23, 15), (24, 27), (28.5, 39.8)]),
   B([(23, 16.5), (22.5, 7.5), (31.5, 7)]), A([(32, 7), (35, 4.5)], 2.6), A([(32, 7), (35, 9.5)], 2.6),
   *Head(26.5, 11.5, 4.2, bun="r")])

# ---------------- Upper body: pull ----------------
icon("lat-pulldown", "Lat Pulldown", ["Lat Pulldown", "Wide Grip Lat Pulldown"], [
   T([(14, 33), (34, 33)], 4.5), T([(24, 33.5), (24, 41)], 3), T([(14, 41), (34, 41)], 3), T([(16, 27), (32, 27)], 3.6),
   F([(24, 2), (24, 8)], 1.6), A([(8, 8.5), (40, 8.5)], 3),
   B([(11, 8.5), (14, 17.5), (20, 19), (28, 19), (34, 17.5), (37, 8.5)]),
   B([(24, 19), (24, 30.5)]), B([(18, 40), (17.5, 31.5), (24, 30.5), (30.5, 31.5), (30, 40)]),
   *Head(24, 14, 4.1, bun="f")])
icon("chest-supported-row", "Chest Supported Dumbbell Row", ["Chest Supported Dumbbell Row", "Chest Supported Row"], [Shadow(22, 15),
   T([(8, 33), (32, 18)], 4), T([(24, 23), (24, 41)], 3), T([(16, 41), (32, 41)], 3),
   Far([(14, 29.5), (10, 39.8)]),
   B([(29.5, 17), (14, 29.5), (17.5, 39.8)]),
   B([(28, 18), (23, 23.5), (25.5, 28)]), *DBV(25.5, 30.5),
   *Head(33.5, 13, 4.2, bun="r")])
icon("face-pull", "Face Pull", ["Face Pull", "Cable Face Pull"], [Shadow(20),
   TR(37, 3, 6, 39.5), F([(38, 11), (28, 11.5)], 1.6),
   Far([(19, 27), (17, 39.8)]), B([(19.5, 15), (19, 27), (19.5, 39.8)]),
   B([(19.5, 16.5), (25.5, 18), (27, 11.5)]),
   A([(27, 11.5), (29.5, 9)], 2.6), A([(27, 11.5), (29.5, 14)], 2.6),
   *Head(20.5, 9, 4.3, bun="r")])
icon("straight-arm-pulldown", "Straight Arm Pulldown", ["Straight Arm Pulldown", "Cable Straight Arm Pulldown"], [Shadow(20),
   TR(37, 3, 6, 39.5), F([(38, 7), (29.5, 27)], 1.6),
   Far([(19, 27), (16.5, 39.8)]), B([(21, 15), (19, 27), (19.5, 39.8)]),
   B([(21, 16.5), (29.5, 27)]), A([(27, 27), (32, 27)], 2.8),
   Path("M33 10 A 14 14 0 0 1 35 22", 2.4),
   *Head(22.5, 9.5, 4.3, bun="r")])
icon("rear-delt-fly", "Rear Delt Fly", ["Rear Delt Fly", "Dumbbell Rear Delt Fly", "Reverse Fly"], [Shadow(24, 12),
   B([(24, 15), (24, 27)]), B([(21, 39.8), (24, 27), (27, 39.8)]),
   B([(9.5, 22), (19, 16.5), (29, 16.5), (38.5, 22)]),
   *DBV(8.5, 23.5), *DBV(39.5, 23.5),
   *up_arrow(5, 34, 27), *up_arrow(43, 34, 27),
   *Head(24, 9.5, 4.4, bun="f")])
icon("cable-bicep-curl", "Cable Bicep Curl", ["Cable Bicep Curl", "Cable Curl"], [Shadow(20),
   TR(37, 3, 6, 39.5), F([(38, 38), (27, 20.5)], 1.6),
   Far([(19, 27), (16.5, 39.8)]), B([(19, 15), (19, 27), (19.5, 39.8)]),
   B([(19, 17.5), (20.5, 25.5), (26.5, 20.5)]), A([(25, 20.5), (29, 20.5)], 2.8),
   *Head(19, 9.5, bun="r")])
icon("incline-db-curl", "Incline Dumbbell Curl", ["Incline Dumbbell Curl"], [Shadow(24, 15),
   T([(6, 16), (19, 33)], 4), T([(19, 33), (32, 33)], 4), T([(25, 33.5), (25, 41)], 3),
   Far([(18.5, 30.5), (30, 31), (33.5, 39.8)]),
   B([(10, 19.5), (18.5, 31), (30.5, 30.5), (34.5, 39.8)]),
   B([(11.5, 22), (12.5, 31), (18, 26)]), *DBV(19.5, 25.5),
   *Head(7, 14.5, 4.2, bun="up")])

# ---------------- Core ----------------
icon("dead-bug", "Dead Bug", ["Dead Bug"], [MAT,
   B([(12, 37.6), (28, 37.6)]),
   B([(28, 37.6), (28, 27), (36.5, 27)]), Far([(28, 37.6), (40.5, 34)]),
   B([(14, 37), (14.5, 25)]), Far([(14, 37), (4.5, 31)]),
   *Head(8.2, 35.4, 4.2, bun="up")])
icon("bird-dog", "Bird Dog", ["Bird Dog"], [MAT,
   B([(29, 26), (16, 26)]),
   B([(16, 26), (16, 39.6), (21, 39.6)]), Far([(16, 26), (4.5, 24)]),
   B([(29, 26), (29.5, 39.6)]), Far([(29, 27), (41.5, 23)]),
   *Head(34, 22.6, 4.2, bun="r")])
icon("side-plank", "Side Plank", ["Side Plank", "Elbow Side Plank"], [MAT,
   B([(15, 30.5), (40, 38.6)]),
   B([(15, 30.5), (13.5, 38.6), (20, 38.6)]),
   B([(16.5, 31), (24, 24.5)]),
   *Head(11.5, 26.4, 4.2, bun="r")])
icon("pallof-press", "Pallof Press", ["Pallof Press", "Cable Pallof Press"], [Shadow(22, 12),
   TR(38, 3, 6, 39.5), F([(39, 20), (31, 20)], 1.6),
   B([(21, 15), (21, 27)]), B([(17, 39.8), (21, 27), (25, 39.8)]),
   B([(21, 17.5), (31, 20)]), Disc(31.5, 20, 2.2),
   *Arrow(25, 28, 33),
   *Head(21, 9.5, 4.4, bun="f")])
icon("cable-woodchop", "Cable Woodchop", ["Cable Woodchop", "Woodchop"], [Shadow(22, 13),
   TR(38, 3, 6, 39.5), F([(39, 6), (30, 9)], 1.6),
   B([(22, 15), (22, 27)]), B([(17, 39.8), (22, 27), (27, 39.8)]),
   B([(22, 17), (30, 9.5)]), Disc(30.5, 9, 2.2),
   Path("M33 13 Q 26 30 12 34", 2.4), A([(12.8, 30.2), (12, 34), (15.8, 35.2)], 2.4),
   *Head(21, 9.8, 4.3, bun="f")])
icon("hanging-knee-raise", "Hanging Knee Raise", ["Hanging Knee Raise", "Hanging Leg Raise"], [
   A([(8, 6.5), (40, 6.5)], 3), A([(8, 3.4), (8, 9.6)], 4), A([(40, 3.4), (40, 9.6)], 4),
   B([(18, 6.8), (19.5, 15.5), (22, 18), (26, 18), (28.5, 15.5), (30, 6.8)]),
   B([(24, 18), (24, 28)]), B([(24, 28), (32.5, 25.5), (33, 34.5)]),
   *Head(24, 12.6, 3.9, bun="f")])
icon("ab-wheel", "Ab Wheel Rollout", ["Ab Wheel Rollout", "Ab Wheel"], [MAT,
   B([(14.5, 38.6), (14.5, 32.5), (30, 27.5)]),
   B([(30, 27.5), (37.5, 35)]),
   Ring(38.5, 36.5, 4.2, 2.6), Disc(38.5, 36.5, 1.4),
   *Head(34.5, 22.5, 4.2, bun="down")])
icon("hollow-hold", "Hollow Hold", ["Hollow Hold", "Hollow Body Hold"], [MAT,
   Path("M12 33 Q 24 40.5 36 33", 3.6, "ink"),
   B([(12, 33), (4.5, 28.5)]), B([(36, 33), (43, 29)]),
   *Head(9, 26, 3.8, bun="up")])
icon("suitcase-carry", "Suitcase Carry", ["Suitcase Carry", "Single Arm Farmer Carry"], [Shadow(24, 13),
   B([(24, 14.5), (24, 26)]), B([(21, 39.8), (24, 26), (27, 39.8)]),
   B([(20.5, 16.5), (17.5, 25)]), B([(27.5, 16.5), (31.5, 24.5)]),
   *KB(32.2, 31, 4.3),
   *Head(24, 9, 4.5, bun="f")])

# ---------------- Cardio ----------------
icon("incline-walk", "Treadmill Incline Walk", ["Treadmill Incline Walk", "Incline Walk"], [
   L([(5, 40), (41, 31)], 3.4, "tint"), T([(36, 32), (38, 16)], 3), T([(33, 16), (40, 16)], 3),
   Far([(22, 26), (18, 37.5)]),
   B([(22.5, 14), (22, 26), (27.5, 35.5)]),
   B([(22.5, 16), (28, 22)]), Far([(22.5, 16), (17.5, 22.5)]),
   *Head(23, 8.6, 4.3, bun="r")])
icon("stairmaster", "Stairmaster", ["Stairmaster", "Stair Climber"], [
   T([(10, 41), (10, 35), (17, 35), (17, 29), (24, 29), (24, 23), (31, 23), (31, 41)], 3),
   B([(20, 10), (19.5, 21.5), (24.5, 22.5)]), Far([(19.5, 21.5), (14.5, 28.5)]), B([(19.5, 21.5), (21.5, 27.5), (20.5, 28)]),
   B([(20, 12), (26, 17)]),
   *Head(20.5, 4.8, 3.9, bun="r")])
icon("ski-erg", "Ski Erg", ["Ski Erg"], [Shadow(22, 12),
   TR(36, 3, 6, 39.5), F([(37, 6), (27, 28)], 1.6), F([(37, 6), (28.5, 29)], 1.6),
   Far([(16, 26), (16, 39.8)]),
   B([(27, 15), (16, 26), (22, 31), (20, 39.8)]),
   B([(26, 16), (27.5, 29)]), A([(27.5, 27), (27.5, 32)], 2.8),
   *Head(31, 11.5, 4.3, bun="r")])
icon("spin-bike", "Spin Bike", ["Spin Bike", "Indoor Cycling"], [Shadow(24, 15),
   L([(9, 40.5), (39, 40.5)], 3, "tint"), T([(15, 22), (19, 40.5)], 3), T([(32, 15), (33, 40.5)], 3),
   Ring(32, 33, 5.5, 3), T([(11, 21.5), (18.5, 21.5)], 3.4), T([(29, 14.5), (35, 14.5)], 3.4),
   B([(22, 11), (14.5, 20.5), (24, 24), (24.5, 32)]), Far([(14.5, 20.5), (21, 21.5), (21.5, 31)]),
   B([(21.5, 12.5), (31, 14.5)]),
   *Head(24.5, 6.6, 4, bun="r")])
icon("slam-ball", "Slam Ball", ["Slam Ball", "Ball Slam", "Medicine Ball Slam"], [Shadow(22, 12),
   Far([(19, 24), (16, 39.8)]), B([(22, 13), (19, 24), (26, 31), (24.5, 39.8)]),
   B([(22, 14.5), (31, 22)]),
   Disc(33, 34.5, 5.2), Path("M28.6 32.3 Q 33 36.2 37.4 32.3", 1.4, "paper"),
   A([(33, 22.5), (33, 26.5)], 2.4), A([(30.4, 24), (33, 26.6), (35.6, 24)], 2.4),
   *Head(25, 8.5, 4.3, bun="r")])
icon("sled-push", "Sled Push", ["Sled Push", "Prowler Push"], [Shadow(22, 16),
   B([(23.5, 19.5), (13, 26), (17.5, 33), (14.5, 39.8)]), Far([(13, 26), (8, 33), (6, 39.8)]),
   B([(23, 20), (31, 22)]),
   A([(32, 12), (32, 34)], 3), Rect(31, 31, 13, 9, 2.5), A([(31, 40.5), (44, 40.5)], 2.4),
   *Head(27, 16, 4.2, bun="r")])

# ---------------- Mobility and recovery ----------------
icon("thoracic-rotation", "Thoracic Spine Rotation", ["Thoracic Spine Rotation", "Open Book Stretch"], [MAT,
   B([(12, 38.6), (24, 38.6)]),
   B([(24, 38.6), (30, 30), (36, 37.5)]),
   B([(13.5, 38), (19, 39.4)]), B([(13.5, 37.5), (12, 23.5)]),
   Path("M5 24 A 10 10 0 0 1 9 16", 2.4),
   *Head(8.2, 35.5, 4.2, bun="up")])
icon("hip-90-90", "90/90 Hip Switch", ["90/90 Hip Switch", "90/90 Stretch"], [MAT,
   B([(22, 15), (22, 36)]),
   B([(22, 36), (32, 37.6), (34, 30)]), B([(22, 36), (13, 38.6), (8, 32)]),
   B([(22, 17.5), (28, 24)]),
   *Head(22, 9.5, 4.4, bun="f")])
icon("couch-stretch", "Couch Stretch", ["Couch Stretch", "Hip Flexor Stretch"], [MAT,
   TR(3, 22, 9, 20, 2.5),
   B([(23, 15), (21.5, 27), (31, 28.5), (31.5, 39.8)]),
   B([(21.5, 27), (15, 38.6), (11, 26)]),
   B([(23, 17), (29.5, 24)]),
   *Head(23.5, 9.5, 4.3, bun="r")])
icon("worlds-greatest-stretch", "World's Greatest Stretch", ["World's Greatest Stretch"], [Shadow(22, 15),
   B([(29.5, 21), (17.5, 26.5), (8, 37.5), (5, 39.8)]),
   B([(17.5, 26.5), (30.5, 30), (30, 39.8)]),
   B([(28.5, 22), (25.5, 39.8)]), B([(28.5, 21.5), (34, 8.5)]),
   *Head(33.5, 18.5, 4.2, bun="r")])
icon("foam-roll-quads", "Foam Roll Quads", ["Foam Roll Quads", "Foam Rolling Quads"], [MAT,
   *Roller(24, 37.6, 3.8),
   B([(33, 28), (24, 33), (8, 36)]),
   B([(32.5, 28.5), (33, 39), (38.5, 39)]),
   *Head(37.5, 24.5, 4.3, bun="down")])
icon("foam-roll-thoracic", "Foam Roll Thoracic Spine", ["Foam Roll Thoracic Spine", "Foam Rolling Upper Back"], [MAT,
   *Roller(16, 36, 3.8),
   B([(14, 31.5), (27, 31), (33.5, 25.5), (36, 39.8)]),
   B([(14, 31), (9, 24), (13, 21)]),
   *Head(9.5, 28.5, 4.2, bun="up")])
icon("reformer-pilates", "Reformer Pilates Class", ["Reformer Pilates Class", "Reformer Pilates"], [
   TR(4, 32, 40, 4, 2), T([(7, 36), (7, 41)]), T([(41, 36), (41, 41)]), T([(37, 22), (37, 32)], 3),
   B([(9.5, 30), (21, 29.5), (28, 20.5), (36.5, 22)]),
   B([(12, 29.8), (23, 26.5)]),
   F([(23, 26.5), (37, 23.5)], 1.4),
   *Head(6.3, 26.8, 3.8, bun="up")])
