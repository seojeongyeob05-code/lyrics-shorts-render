# 02강 2회차(해설 재대조) 새 문제 검산: 방법 1 직접 대입, 방법 2 치환한 식을 sympy dsolve 로
import sympy as sp
x, C = sp.symbols('x C', real=True)
u = sp.Function('u')(x)
def res(Y, f): return sp.simplify(sp.diff(Y, x) - f(Y))
# 52: y' = (y + 4x)^2 -> y = -4x + 2 tan(2x + C)
f = lambda Y: (Y + 4*x)**2
assert res(-4*x + 2*sp.tan(2*x + C), f) == 0
for W in [-4*x + sp.tan(x + C), -4*x + sp.tan(2*x + C)/2, -4*x + 4*sp.tan(4*x + C)]:
    assert res(W, f) != 0
print(sp.dsolve(u.diff(x) - (u**2 + 4)))      # u = y + 4x
# 76: y' + 4xy + 7 = y^2 + 4x^2 -> u = 2x - y, u' = 9 - u^2
y = sp.Function('y')(x)
yprime = y**2 + 4*x**2 - 4*x*y - 7
U = 2*x - y
uprime = sp.expand(2 - yprime)
assert sp.simplify(uprime - (9 - U**2)) == 0
for W in [U**2 - 9, U**2 - 7, 2 - U**2]:
    assert sp.simplify(uprime - W) != 0
# 해설 답 y = 2x + 3(1 + c e^{6x})/(1 - c e^{6x}) 도 확인
Y = 2*x + 3*(1 + C*sp.exp(6*x))/(1 - C*sp.exp(6*x))
assert sp.simplify(Y.diff(x) + 4*x*Y + 7 - Y**2 - 4*x**2) == 0
# 45: xy' = y + 3x^4 cos^2(y/x) -> y = x arctan(x^3 + C)
xp = sp.symbols('xp', positive=True)
f = lambda Y: (Y + 3*xp**4*sp.cos(Y/xp)**2)/xp
r = lambda Y: sp.simplify(sp.diff(Y, xp) - f(Y))
assert r(xp*sp.atan(xp**3 + C)) == 0
for W in [xp*sp.tan(xp**3 + C), xp*sp.atan(xp**4 + C), sp.atan(xp**3 + C)]:
    assert r(W) != 0
v = sp.Function('v')(xp)
print(sp.dsolve(xp*v.diff(xp) - 3*xp**3*sp.cos(v)**2))   # v = y/x
print('verify02c OK')
