# 11강 2회차: 해설 259번 f - f''/a^2 = k f 의 경우 나누기 검산 (방법1 대입, 방법2 dsolve)
from sympy import symbols, Function, Eq, dsolve, exp, cos, sin, sqrt, diff, simplify, Rational
x, a, C1, C2 = symbols('x a C1 C2', positive=True)
f = Function('f')
L = lambda y, k: simplify(y - diff(y, x, 2)/a**2 - k*y)
k = 3  # 1 < k
ans = C1*cos(a*sqrt(k-1)*x) + C2*sin(a*sqrt(k-1)*x)
print("k=3 answer:", L(ans, k))
for nm, y in [("exp ±a√(k-1)", C1*exp(a*sqrt(k-1)*x) + C2*exp(-a*sqrt(k-1)*x)),
              ("cos a√(k+1)", C1*cos(a*sqrt(k+1)*x) + C2*sin(a*sqrt(k+1)*x)),
              ("cos √(k-1) (a 누락)", C1*cos(sqrt(k-1)*x) + C2*sin(sqrt(k-1)*x)),
              ("C1+C2x", C1 + C2*x)]:
    print("  wrong", nm, ":", L(y, k) != 0)
print("dsolve k=3:", dsolve(Eq(f(x) - f(x).diff(x, 2)/a**2, 3*f(x))).rhs)
print("k=1 C1+C2x:", L(C1 + C2*x, 1), "| k=1/2 exp:", L(C1*exp(a*sqrt(Rational(1,2))*x), Rational(1,2)))
