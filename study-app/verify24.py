# 24강 검산: 제2이동정리가 들어간 ODE (라플라스 풀이 vs 구간별 직접 풀이)
from sympy import symbols, Function, dsolve, Eq, exp, sin, cos, pi, simplify, laplace_transform, inverse_laplace_transform, Heaviside, Rational, integrate, oo

t = symbols('t', positive=True)
s = symbols('s', positive=True)
u = lambda a: Heaviside(t - a)
y = Function('y')


def L(f):
    return simplify(laplace_transform(f, t, s, noconds=True))


def Linv(F):
    return simplify(inverse_laplace_transform(F, s, t))


# 입력 변환
for nm, f, expect in [("1-u(t-2)", 1 - u(2), (1 - exp(-2 * s)) / s),
                      ("t - t u(t-1)", t - t * u(1), 1 / s**2 - exp(-s) * (1 / s**2 + 1 / s)),
                      ("sin t (1-u(t-pi))", sin(t) * (1 - u(pi)), (1 + exp(-pi * s)) / (s**2 + 1)),
                      ("cos t u(t-2pi)", cos(t) * u(2 * pi), exp(-2 * pi * s) * s / (s**2 + 1))]:
    print(f"L{{{nm}}} = {L(f)}  | expected same: {simplify(L(f) - expect) == 0}")


def check(nm, yexpr, ode_lhs, rhs, ics, pts):
    # 구간 안의 점에서 ODE 잔차, 초기조건
    res = [simplify((ode_lhs(yexpr) - rhs).subs(t, p)) for p in pts]
    print(f"{nm}: residual at {pts} = {res} | ICs = {[simplify(c(yexpr)) for c in ics]}")


D = lambda f, n=1: f.diff(t, n)
# y' + y = u(t-1), y(0)=0
ya = (1 - exp(-(t - 1))) * u(1)
print("y'+y=u(t-1):", Linv(exp(-s) / (s * (s + 1))), "| app:", ya)
# y' + y = 1 - u(t-2), y(0)=0
yb = (1 - exp(-t)) - (1 - exp(-(t - 2))) * u(2)
print("y'+y=1-u(t-2) Laplace:", Linv((1 - exp(-2 * s)) / (s * (s + 1))))
check("  app", yb, lambda f: D(f) + f, 1 - u(2), [lambda f: f.subs(t, 0)], [Rational(1, 2), 3, 5])
# Y = e^{-3s}/(s(s+2))
print("e^{-3s}/(s(s+2)) ->", Linv(exp(-3 * s) / (s * (s + 2))))
# y'' + y = u(t-pi), y(0)=y'(0)=0
print("y''+y=u(t-pi), 0,0:", Linv(exp(-pi * s) / (s * (s**2 + 1))))
# y'' + y = u(t-pi), y(0)=1, y'(0)=0
Y = (s + exp(-pi * s) / s) / (s**2 + 1)
yc = Linv(Y)
print("y''+y=u(t-pi), 1,0:", yc, "| y(2pi) =", simplify(yc.subs(t, 2 * pi)))
check("  app", cos(t) + (1 + cos(t)) * u(pi), lambda f: D(f, 2) + f, u(pi), [lambda f: f.subs(t, 0), lambda f: D(f).subs(t, 0)], [1, 4, 7])
# 연속성 확인 (t = pi 에서)
yy = cos(t) + (1 + cos(t)) * u(pi)
print("  continuity at pi:", simplify(yy.subs(t, pi - Rational(1, 10**6)) - yy.subs(t, pi + Rational(1, 10**6))).evalf(5))
