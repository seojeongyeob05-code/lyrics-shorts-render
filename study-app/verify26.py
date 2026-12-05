# 26강 검산: 합성곱, 변환의 도함수 (합성곱 적분 직접 계산 + sympy 변환/역변환)
from sympy import symbols, integrate, laplace_transform, inverse_laplace_transform, exp, sin, cos, sinh, log, diff, simplify, Function, dsolve, Eq, Heaviside

t, tau = symbols('t tau', positive=True)
s = symbols('s', positive=True)
y = Function('y')


def L(f):
    return simplify(laplace_transform(f, t, s, noconds=True))


def Linv(F):
    return simplify(inverse_laplace_transform(F, s, t).subs(Heaviside(t), 1))


def conv(f, g):
    return simplify(integrate(f.subs(t, tau) * g.subs(t, t - tau), (tau, 0, t)))


print("1*t:", conv(1 + 0 * t, t), "| L^-1{1/s^3}:", Linv(1 / s**3))
print("t*t:", conv(t, t), "| L^-1{1/s^4}:", Linv(1 / s**4))
print("1*sin:", conv(1 + 0 * t, sin(t)), "| L^-1:", Linv(1 / (s * (s**2 + 1))))
print("sin*sin:", conv(sin(t), sin(t)), "| L^-1{1/(s^2+1)^2}:", Linv(1 / (s**2 + 1)**2))
print("sin*cos:", conv(sin(t), cos(t)), "| L^-1{s/(s^2+1)^2}:", Linv(s / (s**2 + 1)**2))
print("L{t sin t}:", L(t * sin(t)), "| -d/ds:", simplify(-diff(1 / (s**2 + 1), s)))
print("L{t e^2t}:", L(t * exp(2 * t)), "| L{t^2 sin t}:", L(t**2 * sin(t)), "| (+)d2/ds2:", simplify(diff(1 / (s**2 + 1), s, 2)))
# ln 역변환: F = ln((s+1)/(s-1)),  t f = -L^-1{F'}
F = log((s + 1) / (s - 1))
g = Linv(simplify(diff(F, s)))
f = simplify(-g / t)
print("L^-1{F'}:", g, "| f:", f, "| = 2 sinh t / t:", simplify(f - 2 * sinh(t) / t) == 0)
print("check L{2 sinh t / t} numerically at s=3:", (laplace_transform(2 * sinh(t) / t, t, 3, noconds=True)).evalf() if False else "skip", "| ln(4/2) =", log(2).evalf())
from sympy import Integral, oo, N
print("  numeric int_0^inf e^{-3t} 2sinh t/t dt =", N(Integral(exp(-3 * t) * 2 * sinh(t) / t, (t, 0, oo))))
# ODE 공진
print("y''+y=cos t, 0,0:", dsolve(Eq(y(t).diff(t, 2) + y(t), cos(t)), ics={y(0): 0, y(t).diff(t).subs(t, 0): 0}).rhs, "| Laplace:", Linv(s / (s**2 + 1)**2))
