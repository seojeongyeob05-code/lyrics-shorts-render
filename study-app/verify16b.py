# 16강 2회차 검증: 직접 대입 + sympy dsolve
import sympy as sp
x = sp.symbols('x', positive=True); L = sp.log(x)
def EC(y, a, b, c=1): return sp.simplify(c*x**2*sp.diff(y, x, 2) + a*x*sp.diff(y, x) + b*y)
# 361: 2x^2y''+5xy'+y = x^2-x, y_p = x^2/15 - x/6
yp = x**2/15 - x/6; assert sp.simplify(EC(yp, 5, 1, 2) - (x**2 - x)) == 0
assert sp.simplify(EC(x**2/30 - x/12, 5, 1, 2) - (x**2 - x)) != 0   # 오답: 우변만 2로 나눔
assert sp.simplify(EC(x**2/15, 5, 1, 2) - (x**2 - x)) != 0          # 오답: 최고차항만
# 362: x^2y''-xy'+y = 2x, y_h = x, x ln x, y_p = x(ln x)^2
assert EC(x, -1, 1) == 0 and EC(x*L, -1, 1) == 0
assert sp.simplify(EC(x*L**2, -1, 1) - 2*x) == 0
# 366: x^2y''+7xy'+9y = 5cos(2lnx)-12sin(2lnx), y_p = cos(2 ln x)
r = 5*sp.cos(2*L) - 12*sp.sin(2*L)
assert sp.simplify(EC(sp.cos(2*L), 7, 9) - r) == 0
for wrong in [sp.sin(2*L), r, sp.cos(2*L) - sp.sin(2*L)]:
    assert sp.simplify(EC(wrong, 7, 9) - r) != 0
assert EC(x**-3, 7, 9) == 0 and sp.simplify(EC(x**-3*L, 7, 9)) == 0
# 367: x^2y''+xy'-y = 16x^3, y(1)=-1, y'(1)=1 -> y = -4x + 1/x + 2x^3
y = -4*x + 1/x + 2*x**3
assert sp.simplify(EC(y, 1, -1) - 16*x**3) == 0
assert y.subs(x, 1) == -1 and sp.diff(y, x).subs(x, 1) == 1
# 기존 문제 재확인: x^3 -> A=1/2, x -> A=-1, ln x -> A=1/2, B=3/4
assert sp.simplify(EC(x**3/2, -2, 2) - x**3) == 0
assert sp.simplify(EC(-x*L, -2, 2) - x) == 0
assert sp.simplify(EC(L/2 + sp.Rational(3, 4), -2, 2) - L) == 0
# 두 번째 방법: dsolve (x=e^t 치환한 상수계수 식으로)
t = sp.symbols('t'); Y = sp.Function('Y')
def ce(a, b, rhs, c=1):  # c x^2 y'' + a x y' + b y = rhs(e^t)  ->  c Y'' + (a-c) Y' + b Y
    return sp.dsolve(c*Y(t).diff(t, 2) + (a - c)*Y(t).diff(t) + b*Y(t) - rhs)
print(ce(5, 1, sp.exp(2*t) - sp.exp(t), 2))
print(ce(-1, 1, 2*sp.exp(t)))
print(ce(7, 9, 5*sp.cos(2*t) - 12*sp.sin(2*t)))
s = sp.dsolve(Y(t).diff(t, 2) - Y(t) - 16*sp.exp(3*t), ics={Y(0): -1, Y(t).diff(t).subs(t, 0): 1})
print(s)  # Y'(0) = x y'(1) = 1
print('verify16b OK')
