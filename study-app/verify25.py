# 25강 검산: 디랙 델타 (sympy DiracDelta + 블록 극한 정의 두 가지)
from sympy import symbols, DiracDelta, Heaviside, laplace_transform, inverse_laplace_transform, integrate, exp, sin, cos, sinh, pi, oo, limit, simplify, diff, Rational

t = symbols('t', positive=True)
s, k = symbols('s k', positive=True)
d = lambda a: DiracDelta(t - a)


def L(f):
    return simplify(laplace_transform(f, t, s, noconds=True))


def Linv(F):
    return simplify(inverse_laplace_transform(F, s, t))


# 정의: 블록 (1/k)[u(t-a)-u(t-a-k)] 의 변환과 k->0 극한
a = symbols('a', positive=True)
Fk = simplify(integrate(exp(-s * t) / k, (t, a, a + k)))
print("block transform:", Fk, "| k->0:", limit(Fk, k, 0))
print("lim (1-e^{-ks})/(ks):", limit((1 - exp(-k * s)) / (k * s), k, 0))
print("L{delta(t-2)}:", L(d(2)), "| sift cos t at pi:", integrate(cos(t) * d(pi), (t, 0, oo)))
print("L{t^2 delta(t-3)}:", L(t**2 * d(3)), "| L{sinh t delta(t-1)}:", L(sinh(t) * d(1)), "| L{e^{2t} delta(t-3)}:", L(exp(2 * t) * d(3)))
# 블록 극한으로 L{t^2 delta(t-3)} 확인
print("block-limit t^2 at 3:", limit(simplify(integrate(t**2 * exp(-s * t) / k, (t, 3, 3 + k))), k, 0))
# ODE들
print("y'+3y=delta, 0:", Linv(1 / (s + 3)))
y1 = Linv(exp(-pi * s) / (s**2 + 1)); print("y''+y=delta(t-pi), 0,0:", y1)
y2 = Linv(s / (s**2 + 1) + exp(-2 * pi * s) / (s**2 + 1)); print("y''+y=delta(t-2pi), 1,0:", y2)
y3 = Linv(exp(-pi * s) / ((s + 1)**2 + 1)); print("y''+2y'+2y=delta(t-pi), 0,0:", y3)
print("  same as -e^{-(t-pi)} sin t u(t-pi):", simplify(y3 - (-exp(-(t - pi)) * sin(t) * Heaviside(t - pi))) == 0)
# 점프: y 연속, y' 는 1만큼 점프
eps = Rational(1, 10**8)
ys = -sin(t) * Heaviside(t - pi)
yp = diff(-sin(t), t)  # t>pi branch derivative
print("y(pi-)=", 0, "y(pi+)=", (-sin(t)).subs(t, pi), "| y'(pi-)=", 0, "y'(pi+)=", yp.subs(t, pi))
