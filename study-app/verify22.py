# 22강 검산: 라플라스로 ODE 풀기 (라플라스 풀이 + dsolve 두 가지)
from sympy import symbols, Function, dsolve, Eq, exp, sin, cos, pi, simplify, apart, inverse_laplace_transform, Heaviside, laplace_transform, solve

t = symbols('t', positive=True)
s, b = symbols('s b')
y = Function('y')


def Linv(F):
    return simplify(inverse_laplace_transform(F, s, t).subs(Heaviside(t), 1))


cases = [
    ("y'+2y=0, y0=3", Eq(y(t).diff(t) + 2 * y(t), 0), {y(0): 3}, 3 / (s + 2)),
    ("y''+y=0, 0, 2", Eq(y(t).diff(t, 2) + y(t), 0), {y(0): 0, y(t).diff(t).subs(t, 0): 2}, 2 / (s**2 + 1)),
    ("y''-3y'+2y=0, 1, 0", Eq(y(t).diff(t, 2) - 3 * y(t).diff(t) + 2 * y(t), 0), {y(0): 1, y(t).diff(t).subs(t, 0): 0}, (s - 3) / ((s - 1) * (s - 2))),
    ("y''+2y'+2y=0, 0, 1", Eq(y(t).diff(t, 2) + 2 * y(t).diff(t) + 2 * y(t), 0), {y(0): 0, y(t).diff(t).subs(t, 0): 1}, 1 / ((s + 1)**2 + 1)),
    ("y''+4y=8, 0, 0", Eq(y(t).diff(t, 2) + 4 * y(t), 8), {y(0): 0, y(t).diff(t).subs(t, 0): 0}, 8 / (s * (s**2 + 4))),
    ("y''+2y'+5y=0, 1, 0", Eq(y(t).diff(t, 2) + 2 * y(t).diff(t) + 5 * y(t), 0), {y(0): 1, y(t).diff(t).subs(t, 0): 0}, (s + 2) / ((s + 1)**2 + 4)),
]
for nm, ode, ics, Y in cases:
    a = Linv(Y)
    d = dsolve(ode, ics=ics).rhs
    print(f"{nm:22} Laplace: {a}  | dsolve: {d}  | same: {simplify(a - d) == 0}")
print("apart 8/(s(s^2+4)):", apart(8 / (s * (s**2 + 4)), s))
# 유형 1: y''+y=0, y(0)=1, y(pi/2)=3 -> y'(0)=b 로 두기
Yb = (s + b) / (s**2 + 1)
yb = Linv(Yb)
bsol = solve(Eq(yb.subs(t, pi / 2), 3), b)
print("type 1: y =", yb, "| b =", bsol, "| dsolve:", dsolve(Eq(y(t).diff(t, 2) + y(t), 0), ics={y(0): 1, y(pi / 2): 3}).rhs)
# 유형 2: y''+y=0, y(pi)=1, y'(pi)=0  -> t~ = t - pi
tt = symbols('tt', positive=True)
print("type 2: y~ = cos(tt) -> y =", simplify(cos(t - pi)), "| dsolve:", dsolve(Eq(y(t).diff(t, 2) + y(t), 0), ics={y(pi): 1, y(t).diff(t).subs(t, pi): 0}).rhs)
# 분자 덩어리 실수: (s+2) 를 (s+1)로만 보면 e^-t cos2t
print("numerator mistake e^-t cos 2t is a solution of IVP?", simplify(Linv((s + 1) / ((s + 1)**2 + 4)) - Linv((s + 2) / ((s + 1)**2 + 4))) == 0)
# y''' 변환
f = Function('f')
print("L{y'''} check with y = e^{2t}:", simplify(laplace_transform(8 * exp(2 * t), t, s, noconds=True) - (s**3 / (s - 2) - s**2 * 1 - s * 2 - 4)))
