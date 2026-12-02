# 23강 검산: 단위계단함수, 제2이동정리 (sympy 변환 + 정의 적분 구간 나눠 계산)
from sympy import symbols, laplace_transform, inverse_laplace_transform, integrate, exp, sin, cos, pi, oo, simplify, Heaviside, Piecewise

t = symbols('t', positive=True)
s = symbols('s', positive=True)
u = lambda a: Heaviside(t - a)


def L(f):
    return simplify(laplace_transform(f, t, s, noconds=True))


def Lpiece(pieces):  # [(expr, a, b)] 정의 적분을 구간별로
    return simplify(sum(integrate(exp(-s * t) * e, (t, a, b)) for e, a, b in pieces))


chk = [
    ("u(t-2)", u(2), [(1, 2, oo)]),
    ("t u(t-1)", t * u(1), [(t, 1, oo)]),
    ("3u(t-2)", 3 * u(2), [(3, 2, oo)]),
    ("(t-1)^2 u(t-1)", (t - 1)**2 * u(1), [((t - 1)**2, 1, oo)]),
    ("sin t u(t-pi/2)", sin(t) * u(pi / 2), [(sin(t), pi / 2, oo)]),
    ("block 2[u(t-1)-u(t-3)]", 2 * (u(1) - u(3)), [(2, 1, 3)]),
    ("t+(1-t)u(t-1)", t + (1 - t) * u(1), [(t, 0, 1), (1, 1, oo)]),
]
for nm, f, pcs in chk:
    a, b = L(f), Lpiece(pcs)
    print(f"{nm:24} sympy: {a}  | 구간 적분: {b}  | same: {simplify(a - b) == 0}")
print("wrong Q&A2 e^{-2s}(3/s+2/s^2) vs right:", simplify(exp(-2 * s) * (3 / s + 2 / s**2) - L(3 * u(2))) != 0)
print("sin t u(t-pi/2) expected e^{-pi s/2} s/(s^2+1):", simplify(L(sin(t) * u(pi / 2)) - exp(-pi * s / 2) * s / (s**2 + 1)) == 0)
for nm, F in [("e^{-3s}/s^2", exp(-3 * s) / s**2), ("s e^{-pi s}/(s^2+1)", s * exp(-pi * s) / (s**2 + 1)), ("e^{-2s}/(s+1)^2", exp(-2 * s) / (s + 1)**2)]:
    print("inverse", nm, ":", simplify(inverse_laplace_transform(F, s, t)))
# 오답들은 다른 함수
g = lambda f: f.subs(t, 3)
print("t=3 값 — 정답 t+(1-t)u(t-1):", g(t + (1 - t) * u(1)), "| t-u(t-1):", g(t - u(1)), "| t(1-u(t-1)):", g(t * (1 - u(1))), "| 1+(t-1)u(t-1):", g(1 + (t - 1) * u(1)))
