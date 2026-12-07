# 25강 보강: y''+4y=δ(t-π) 순서 문제 검산 (라플라스 직접 + 충격 조건 수동 풀이)
from sympy import symbols, laplace_transform, inverse_laplace_transform, exp, pi, sin, simplify, Heaviside, diff, Function, dsolve, Eq, DiracDelta
t, s = symbols('t s', positive=True)
Y = exp(-pi*s)/(s**2+4)
y = inverse_laplace_transform(Y, s, t)
print("inverse:", simplify(y), "| equals sin2t/2*u(t-pi):", simplify(y - sin(2*t)/2*Heaviside(t-pi)) == 0)
# 방법 2: t>π 구간에서 y''+4y=0, y(π)=0, y'(π+)=1 (충격으로 속도 1 증가)
f = Function('f')
sol = dsolve(Eq(f(t).diff(t,2)+4*f(t),0), ics={f(pi):0, f(t).diff(t).subs(t,pi):1}).rhs
print("t>pi piece:", sol, "| match:", simplify(sol - sin(2*t)/2) == 0)
print("L{delta(t-pi)}:", laplace_transform(DiracDelta(t-pi), t, s, noconds=True))
