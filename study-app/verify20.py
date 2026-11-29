# 20강 검산: 라플라스 변환 기초, 제1이동정리 (sympy 변환 + 정의 적분 두 가지로)
from sympy import symbols, laplace_transform, inverse_laplace_transform, integrate, exp, cos, sin, cosh, oo, simplify, apart, Heaviside

t = symbols('t', positive=True)
s = symbols('s', positive=True)


def L(f):
    return simplify(laplace_transform(f, t, s, noconds=True))


def Ldef(f):
    return simplify(integrate(exp(-s * t) * f, (t, 0, oo), conds='none'))


def Linv(F):
    return simplify(inverse_laplace_transform(F, s, t).subs(Heaviside(t), 1))


for nm, f in [("t^2", t**2), ("t^4", t**4), ("sin 3t", sin(3 * t)), ("cosh 3t", cosh(3 * t)), ("cos^2 t", cos(t)**2),
              ("e^{2t}cos t", exp(2 * t) * cos(t)), ("t^3 e^{-t}", t**3 * exp(-t))]:
    a, b = L(f), Ldef(f)
    print(f"{nm:12} sympy: {a}   | 정의 적분: {b}   | same: {simplify(a - b) == 0}")
print("(cosh 3t) via exponentials:", simplify((1 / (s - 3) + 1 / (s + 3)) / 2))
print("(L cos t)^2 != L cos^2 t:", simplify((s / (s**2 + 1))**2 - L(cos(t)**2)) != 0)
for nm, F in [("6/(s^2+9)", 6 / (s**2 + 9)), ("1/(s-2)^3", 1 / (s - 2)**3), ("(s+3)/((s+1)^2+4)", (s + 3) / ((s + 1)**2 + 4)),
              ("(s+3)/(s^2+2s+5)", (s + 3) / (s**2 + 2 * s + 5))]:
    print(f"inverse {nm}: {Linv(F)}")
# 오답 확인
print("wrong: L{t^2 e^{-2t}/2} =", L(t**2 * exp(-2 * t) / 2), "| L{e^{-t}cos2t} =", L(exp(-t) * cos(2 * t)))
from sympy import sqrt, pi, expand_trig
print("sqrt2 e^-t sin(2t+pi/4) == e^-t(cos2t+sin2t):", simplify(expand_trig(sqrt(2) * sin(2 * t + pi / 4)) - (cos(2 * t) + sin(2 * t))) == 0)
print("cosh 3t 정의 적분은 s > 3 에서 s/(s^2-9) (Piecewise 첫 조건)")
